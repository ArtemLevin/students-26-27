import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { combineJobAttempts, evaluatePublicationGate } from './publication-gate-policy.mjs';
import { parseReleaseBranch, qualifyReleaseScope } from './publication-release-scope.mjs';

const workflowDirectory = '.github/workflows';
const shaPattern = /^[a-f0-9]{40}$/;
const branchName = 'main';

function glob(pattern) {
  if (typeof pattern !== 'string' || !pattern || /[?+\[\]{}\\]/.test(pattern)) {
    throw new Error('Unsupported workflow filter pattern');
  }
  const fragments = pattern.split(/(\*\*\/|\*\*|\*)/).map(piece => {
    if (piece === '**/') return '(?:.*/)?';
    if (piece === '**') return '.*';
    if (piece === '*') return '[^/]*';
    return piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  return new RegExp(`^${fragments.join('')}$`);
}

function applies(filters, value, invert = false) {
  if (!Array.isArray(filters) || !filters.length) throw new Error('Unsupported empty workflow filter list');
  let matches = false;
  for (const filter of filters) {
    if (typeof filter !== 'string') throw new Error('Invalid workflow filter');
    const excluded = filter.startsWith('!');
    if (excluded && invert) throw new Error('Negated ignore filter is unsupported');
    if (glob(excluded ? filter.slice(1) : filter).test(value)) matches = !excluded;
  }
  return invert ? !matches : matches;
}

export function expectedPullRequestWorkflows(definitions, paths, baseRef) {
  return definitions.filter(({ on }) => {
    if (typeof on === 'string') return on === 'pull_request';
    if (Array.isArray(on)) return on.includes('pull_request');
    if (!on || typeof on !== 'object' || !Object.hasOwn(on, 'pull_request')) return false;
    const event = on.pull_request;
    if (event === null) return true;
    if (typeof event !== 'object' || Array.isArray(event) ||
        Object.keys(event).some(key => !['branches', 'branches-ignore', 'paths', 'paths-ignore'].includes(key))) {
      throw new Error('Unsupported pull_request trigger');
    }
    const includeBranches = event.branches;
    const excludeBranches = event['branches-ignore'];
    const includePaths = event.paths;
    const excludePaths = event['paths-ignore'];
    if ((includeBranches && excludeBranches) || (includePaths && excludePaths)) {
      throw new Error('Ambiguous workflow filters');
    }
    if (includeBranches && !applies(includeBranches, baseRef)) return false;
    if (excludeBranches && !applies(excludeBranches, baseRef, true)) return false;
    if (includePaths) return paths.some(file => applies(includePaths, file));
    if (excludePaths) return paths.some(file => applies(excludePaths, file, true));
    return true;
  }).map(definition => definition.path).sort();
}

function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 8 * 1024 * 1024 });
}

function evidencePlan(root, { baseSha, headSha }, parse) {
  const sources = git(root, ['ls-tree', '-r', '-z', '--name-only', baseSha, '--', workflowDirectory])
    .split('\0').filter(file => /\.ya?ml$/.test(file));
  const bases = git(root, ['merge-base', '--all', baseSha, headSha]).trim().split('\n');
  if (bases.length !== 1 || !shaPattern.test(bases[0])) throw new Error('Cannot determine a unique PR merge-base');
  const files = git(root, ['diff', '--name-only', '-z', '--no-renames', bases[0], headSha, '--']).split('\0').filter(Boolean);
  return {
    files,
    workflowChanged: files.some(file => file.startsWith(workflowDirectory + '/')),
    expectedPaths: expectedPullRequestWorkflows(sources.map(path => ({
      path, on: parse(git(root, ['show', `${baseSha}:${path}`])).on
    })), files, branchName)
  };
}

function api(repository, token) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('Expected owner/repository');
  const endpoint = `https://api.github.com/repos/${repository}`;
  return async route => {
    const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(endpoint + route, {
      headers, signal: AbortSignal.timeout(20000), redirect: 'error'
    });
    if (!response.ok) throw new Error(`GitHub API response: ${response.status}`);
    const value = await response.json();
    if (response.headers.get('link')?.includes('rel="next"')) {
      throw new Error('An incomplete GitHub result cannot authorize a merge');
    }
    return value;
  };
}

function pullIdentity(pr, prNumber, expectHead) {
  if (pr.number !== prNumber || pr.state !== 'open' || pr.draft || pr.head?.sha !== expectHead ||
      !shaPattern.test(pr.base?.sha ?? '') || pr.base?.ref !== branchName ||
      !Number.isSafeInteger(pr.base?.repo?.id) || pr.head?.repo?.id !== pr.base.repo.id) {
    throw new Error('The active same-repository PR does not match the reviewed head');
  }
  return { repoId: pr.base.repo.id, prNumber, baseRef: branchName, baseSha: pr.base.sha, headSha: expectHead };
}

export async function assertCurrentRefs(github, pr, identity) {
  const branch = pr.head?.ref;
  if (typeof branch !== 'string' || !branch || branch.split('/').some(part => !part)) {
    throw new Error('Missing PR head branch');
  }
  const route = ref => '/git/ref/heads/' + ref.split('/').map(encodeURIComponent).join('/');
  const [base, head] = await Promise.all([github(route(identity.baseRef)), github(route(branch))]);
  if (base.ref !== 'refs/heads/' + identity.baseRef || base.object?.type !== 'commit' ||
      base.object.sha !== identity.baseSha) {
    throw new Error('PR base does not match the live main branch');
  }
  if (head.ref !== 'refs/heads/' + branch || head.object?.type !== 'commit' ||
      head.object.sha !== identity.headSha) {
    throw new Error('PR head does not match its live branch');
  }
}

function releaseScopeEvidence(root, pr, identity, files, allowedActor) {
  const branch = pr.head.ref;
  const candidate = parseReleaseBranch(branch);
  const scope = { branch, actor: pr.user?.login, allowedActor, ...identity };
  if (!candidate || !allowedActor) return qualifyReleaseScope(scope);
  const { studentId, date } = candidate;
  const { baseSha, headSha } = identity;
  try {
    const contract = JSON.parse(git(root, ['show', `${baseSha}:students/${studentId}/student-contract.json`]));
    const intentSource = git(root, ['show', `${headSha}:pipeline/publication-intents/${studentId}/${date}.json`]);
    const fileModes = new Map(git(root, ['--literal-pathspecs', 'ls-tree', '-r', '-z', headSha, '--', ...files]).split('\0').filter(Boolean)
      .map(row => [row.slice(row.indexOf('\t') + 1), row.split(' ')[0]]));
    return qualifyReleaseScope({ ...scope, body: pr.body, changedFiles: files, fileModes, contract, intentSource,
      parents: git(root, ['show', '-s', '--format=%P', headSha]).trim(),
      message: git(root, ['show', '-s', '--format=%B', headSha]) });
  } catch {
    return { eligible: false, reason: 'release-evidence-unavailable' };
  }
}

export async function collectPublicationEvidence({ repository, prNumber, head, parse, root = process.cwd() }) {
  const github = api(repository, process.env.GH_TOKEN || process.env.GITHUB_TOKEN);
  const pr = await github('/pulls/' + prNumber);
  const identity = pullIdentity(pr, prNumber, head);
  await assertCurrentRefs(github, pr, identity);
  const { expectedPaths, workflowChanged, files } = evidencePlan(root, identity, parse);
  const { workflow_runs: runs } = await github(`/actions/runs?head_sha=${head}&event=pull_request&per_page=100`);
  if (!Array.isArray(runs)) throw new Error('Invalid Actions run response');
  const snapshots = await Promise.all(runs.filter(run => run.head_sha === head && run.status === 'completed' &&
    run.conclusion === 'success' && Number.isSafeInteger(run.id) && Number.isSafeInteger(run.run_attempt))
    .map(async run => {
      if (run.run_attempt < 1 || run.run_attempt > 3) throw new Error('Workflow retry count exceeds the supported bound');
      const attempts = await Promise.all(Array.from({ length: run.run_attempt }, async (_, index) => {
        const attempt = index + 1;
        const result = await github(`/actions/runs/${run.id}/attempts/${attempt}/jobs?per_page=100`);
        return { count: result.total_count, attempt, jobs: result.jobs };
      }));
      return [run.id, combineJobAttempts(run, attempts)];
    }));
  const [currentPr, currentRuns] = await Promise.all([
    github('/pulls/' + prNumber),
    github(`/actions/runs?head_sha=${head}&event=pull_request&per_page=100`)
  ]);
  const current = pullIdentity(currentPr, prNumber, head);
  if (current.baseSha !== identity.baseSha) throw new Error('The PR base advanced during verification');
  const revision = items => JSON.stringify(items.map(run =>
    [run.id, run.run_attempt, run.status, run.conclusion]).sort((a, b) => a[0] - b[0]));
  if (!Array.isArray(currentRuns.workflow_runs) || revision(currentRuns.workflow_runs) !== revision(runs)) {
    throw Object.assign(new Error('CI evidence changed during verification'), { code: 'CI_EVIDENCE_CHANGED' });
  }
  await assertCurrentRefs(github, currentPr, identity);
  const result = evaluatePublicationGate({ identity, expectedPaths, runs, jobSnapshots: new Map(snapshots) });
  const releaseScope = releaseScopeEvidence(root, currentPr, identity, files, process.env.PUBLICATION_RELEASE_ACTOR);
  return {
    ...result,
    identity,
    workflowChanged,
    releaseScope,
    automationEligible: result.status === 'success' && !workflowChanged && releaseScope.eligible && currentPr.mergeable === true
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: {
      repository: { type: 'string' }, pr: { type: 'string' }, head: { type: 'string' }
    } });
    const repository = values.repository ?? process.env.GITHUB_REPOSITORY;
    const prNumber = Number(values.pr);
    if (!shaPattern.test(values.head ?? '') || !Number.isSafeInteger(prNumber) || prNumber < 1) {
      throw new Error('Expected --pr NUMBER and --head SHA');
    }
    const { parse } = await import(process.env.PUBLICATION_YAML_MODULE || 'yaml');
    const evidence = await collectPublicationEvidence({ repository, prNumber, head: values.head, parse });
    console.log(JSON.stringify(evidence, null, 2));
    process.exitCode = evidence.status === 'success' ? 0 : 1;
  } catch (error) {
    console.error('Publication evidence could not be verified:', error.message);
    process.exitCode = 1;
  }
}

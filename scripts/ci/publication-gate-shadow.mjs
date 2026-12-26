import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { waitForReleaseCI } from '../publication-release-pr.mjs';
import { collectPublicationEvidence } from './publication-gate-evidence.mjs';

const shaPattern = /^[a-f0-9]{40}$/;
const repositoryPattern = /^[\w.-]+\/[\w.-]+$/;

export function shadowPullRequest(event) {
  const repository = event?.repository;
  const run = event?.workflow_run;
  if (run?.name !== 'Publication impact shadow' || run.event !== 'pull_request' || run.status !== 'completed') {
    return { reason: 'not-a-completed-pr-impact-run' };
  }
  if (!Number.isSafeInteger(repository?.id) || !repositoryPattern.test(repository.full_name ?? '') ||
      run.repository?.id !== repository.id || run.head_repository?.id !== repository.id) {
    return { reason: 'not-a-same-repository-pr' };
  }
  const matches = (Array.isArray(run.pull_requests) ? run.pull_requests : []).filter(pr =>
    Number.isSafeInteger(pr.number) && pr.number > 0 && pr.base?.ref === 'main' &&
    shaPattern.test(pr.base.sha ?? '') && shaPattern.test(run.head_sha ?? '') && pr.head?.sha === run.head_sha);
  if (matches.length !== 1) return { reason: 'missing-or-ambiguous-exact-pr' };
  const [pr] = matches;
  return { pullRequest: { repository: repository.full_name, number: pr.number, sha: run.head_sha, baseSha: pr.base.sha } };
}

export async function observePublicationShadow({ event, fetchHead, collect, waitForCI = waitForReleaseCI }) {
  const { pullRequest, reason } = shadowPullRequest(event);
  if (!pullRequest) return { status: 'unavailable', reason };
  try {
    if (await fetchHead(pullRequest.number) !== pullRequest.sha) {
      return { status: 'unavailable', reason: 'pr-head-advanced', pullRequest };
    }
    const result = await waitForCI({ pullRequest, collect, timeoutMs: 12 * 60_000 });
    return { ...result, pullRequest };
  } catch (error) {
    return { status: 'unavailable', reason: error.message, pullRequest };
  }
}

function fetchHead(prNumber) {
  const localRef = 'refs/remotes/origin/publication-gate-shadow-pr';
  execFileSync('git', ['fetch', '--no-tags', '--no-recurse-submodules', 'origin',
    `+refs/pull/${prNumber}/head:${localRef}`], { stdio: ['ignore', 'ignore', 'pipe'] });
  return execFileSync('git', ['rev-parse', '--verify', localRef + '^{commit}'], { encoding: 'utf8' }).trim();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const event = JSON.parse(await fs.readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const { parse } = await import(process.env.PUBLICATION_YAML_MODULE || 'yaml');
  const result = await observePublicationShadow({
    event, fetchHead, collect: args => collectPublicationEvidence({ ...args, parse })
  });
  const pr = result.pullRequest;
  console.log(JSON.stringify(result, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) {
    await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, [
      '## Publication gate (shadow)', '',
      `- Verdict: **${result.status}**`,
      ...(pr ? [`- PR #${pr.number}, head \`${pr.sha}\`, base \`${pr.baseSha}\`.`] : []),
      '- This run records an advisory verdict. The detailed evidence is in the job log.',
      ''
    ].join('\n'));
  }
}

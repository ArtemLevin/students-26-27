import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isCalendarDate } from '../pipeline/student/contract.mjs';
import { openReleasePullRequest } from './publication-release-pr.mjs';

const studentIdPattern = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;
const shaPattern = /^[a-f0-9]{40}$/;
const assets = new Map([
  ['site', ['html', 'css', 'js']],
  ['pdf_docs', ['pdf']],
  ['tex_docs', ['tex']],
  ['images', ['png', 'jpg', 'jpeg', 'webp']],
  ['review_docs', ['pdf', 'tex']]
]);
const digest = value => createHash('sha256').update(value).digest('hex');

function allowedAsset(relative, date) {
  if (relative === `site/data/practice-publications/${date}.json`) return true;
  const [year, month, day] = date.split('-');
  const filenamePrefix = `${day}.${month}.${year.slice(-2)}`;
  const [folder, filename, extra] = relative.split('/');
  if (extra || !filename?.startsWith(filenamePrefix)) return false;
  const suffix = filename.slice(filenamePrefix.length);
  const match = suffix.match(/^(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?\.([a-z0-9]+)$/);
  return Boolean(match && assets.get(folder)?.includes(match[1]));
}

function readArgs(manifest) {
  const keys = new Set(['version', 'studentId', 'date', 'intent', 'files', 'stage04', 'browserScenarios']);
  if (!manifest || typeof manifest !== 'object' || Object.keys(manifest).some(key => !keys.has(key)) ||
      manifest.version !== 1 || !studentIdPattern.test(manifest.studentId ?? '') ||
      !isCalendarDate(manifest.date) || typeof manifest.intent !== 'string' || !Array.isArray(manifest.files) ||
      ['stage04', 'browserScenarios'].some(field => Object.hasOwn(manifest, field) && typeof manifest[field] !== 'string')) {
    throw new Error('Invalid release manifest');
  }
  const seen = new Set();
  for (const entry of manifest.files) {
    if (!entry || Object.keys(entry).some(key => !['source', 'destination', 'replaceFrom'].includes(key)) ||
        typeof entry.source !== 'string' || typeof entry.destination !== 'string' ||
        !allowedAsset(entry.destination, manifest.date) || seen.has(entry.destination) ||
        (entry.replaceFrom !== undefined && !/^[a-f0-9]{64}$/.test(entry.replaceFrom))) {
      throw new Error('Invalid or duplicate release asset');
    }
    seen.add(entry.destination);
  }
  return manifest;
}

async function sourceBytes(directory, relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) ||
      relative.split(/[\\/]/).some(part => !part || part === '.' || part === '..')) {
    throw new Error('Input files must be relative to the manifest');
  }
  const file = await fs.realpath(path.join(directory, relative));
  if (!file.startsWith(directory + path.sep) || !(await fs.stat(file)).isFile()) {
    throw new Error('Input points outside the candidate package');
  }
  return fs.readFile(file);
}

async function prepareCandidate(manifestPath) {
  const file = await fs.realpath(manifestPath);
  const directory = path.dirname(file);
  const manifest = readArgs(JSON.parse(await fs.readFile(file, 'utf8')));
  const intent = await sourceBytes(directory, manifest.intent);
  const stage04 = manifest.stage04 ? await sourceBytes(directory, manifest.stage04) : null;
  const browserScenarios = manifest.browserScenarios ? await sourceBytes(directory, manifest.browserScenarios) : null;
  const files = await Promise.all(manifest.files.map(async entry => ({
    ...entry, bytes: await sourceBytes(directory, entry.source)
  })));
  const summary = files.map(entry => [entry.destination, digest(entry.bytes), entry.replaceFrom ?? null])
    .sort(([a], [b]) => a.localeCompare(b));
  const intentHash = digest(intent);
  const inputHash = digest(JSON.stringify([
    manifest.studentId, manifest.date, intentHash, summary,
    stage04 && digest(stage04), browserScenarios && digest(browserScenarios)
  ]));
  return { manifest, intent, stage04, browserScenarios, files, intentHash, inputHash };
}

function exec(root, program, args) {
  return execFileSync(program, args, { cwd: root, encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 8 * 1024 * 1024 });
}

function git(root, ...args) {
  return exec(root, 'git', args).trim();
}

async function writeCandidate(root, candidate) {
  const { manifest: { studentId, date }, files, intent, browserScenarios } = candidate;
  const intentPath = `pipeline/publication-intents/${studentId}/${date}.json`;
  const entries = [
    { destination: intentPath, bytes: intent },
    ...files.map(entry => ({ ...entry, destination: `students/${studentId}/${entry.destination}` }))
  ];
  if (browserScenarios) entries.push({
    destination: `scripts/ci/lesson-browser-scenarios/${studentId}/${date}.json`, bytes: browserScenarios
  });
  for (const { destination, bytes, replaceFrom } of entries) {
    const target = path.join(root, destination);
    const parent = path.dirname(target);
    await fs.mkdir(parent, { recursive: true });
    if (await fs.realpath(parent) !== parent) throw new Error('Release output directory is a symbolic link');
    let existing;
    try {
      const mode = await fs.lstat(target);
      if (!mode.isFile()) throw new Error('Release output is not a regular file');
      existing = await fs.readFile(target);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (existing?.equals(bytes)) continue;
    if (existing && digest(existing) !== replaceFrom) throw new Error(`Release conflict at ${destination}`);
    await fs.writeFile(target, bytes, { flag: existing ? 'w' : 'wx' });
  }
  return intentPath;
}

function prepareWorktree(repository, root, base, studentId) {
  git(repository, 'worktree', 'add', '--detach', '--no-checkout', root, base);
  const patterns = [
    '/*', '!/*/', '/pipeline/', '/scripts/', '/shared/', '/design-system/', '/teacher/', '/useful_edu_materials/',
    `/students/${studentId}/`, '/students/**/index.html', '/students/**/design.json',
    '/students/**/dashboard.js', '/students/**/lesson-registry.js', '/students/**/competence-config.js'
  ];
  execFileSync('git', ['sparse-checkout', 'set', '--no-cone', '--stdin'], {
    cwd: root, input: patterns.join('\n') + '\n', stdio: ['pipe', 'pipe', 'pipe']
  });
  git(root, 'reset', '--hard', base);
}

function canonical(root, script, ...args) {
  return JSON.parse(exec(root, process.execPath, [script, ...args]));
}

export function verifyStage04Mastery(analysis, reviewedIntent) {
  const assessed = new Set((reviewedIntent.outcomes ?? []).filter(outcome =>
    outcome.relation === 'assessed' && outcome.confidence === 'exact' && outcome.decision === 'apply'
  ).map(outcome => JSON.stringify([outcome.competencyId, outcome.evidenceAnchor])));
  for (const outcome of analysis.outcomes ?? []) {
    if (outcome.level === undefined) continue;
    const evidence = JSON.stringify([outcome.competencyId, outcome.evidenceAnchor]);
    if (outcome.confidence !== 'exact' || !assessed.has(evidence)) {
      throw new Error('Stage 04 mastery changes require reviewed exact assessed evidence');
    }
  }
}

export function publicationBlockers(plan) {
  const blockers = [];
  if (plan?.executable !== true) blockers.push('Canonical plan is not executable');
  for (const field of ['reviewItems', 'conflicts', 'warnings']) {
    if (!Array.isArray(plan?.[field])) blockers.push(`Invalid canonical plan field: ${field}`);
    else if (plan[field].length) blockers.push(`Canonical plan has ${field}`);
  }
  return blockers;
}

function requireReady(plan) {
  const blockers = publicationBlockers(plan);
  if (blockers.length) throw new Error(blockers.join(', '));
}

export function prepareReleaseCommit({ root, baseSha, studentId, date, inputHash, declaredPaths }) {
  if (!shaPattern.test(baseSha) || !studentIdPattern.test(studentId) || !isCalendarDate(date) ||
      !/^[a-f0-9]{64}$/.test(inputHash) || git(root, 'rev-parse', 'HEAD') !== baseSha) {
    throw new Error('Release commit requires its validated base and identity');
  }
  const baseTree = git(root, 'rev-parse', baseSha + '^{tree}');
  if (git(root, 'write-tree') !== baseTree) throw new Error('Release checkout index must be clean');
  const splitPaths = output => output.split('\0').filter(Boolean);
  const changes = splitPaths(exec(root, 'git', ['diff', '--name-only', '--no-renames', '-z', baseSha, '--']));
  const added = splitPaths(exec(root, 'git', ['ls-files', '--others', '--exclude-standard', '-z']));
  const files = [...new Set([...changes, ...added])].sort();
  const allowed = new Set(declaredPaths);
  if (files.some(file => !allowed.has(file))) throw new Error('Unexpected release checkout changes');
  const removed = git(root, 'diff', '--diff-filter=D', '--name-only', '--no-renames', baseSha, '--');
  if (removed) throw new Error('Release commit cannot delete files');
  if (!files.length) return { status: 'noop', branch: null, sha: null, files };

  git(root, '--literal-pathspecs', 'add', '--', ...files);
  const tree = git(root, 'write-tree');
  if (tree === baseTree) return { status: 'noop', branch: null, sha: null, files: [] };
  const branch = `publication/${studentId}/${date}-${inputHash.slice(0, 12)}-${baseSha.slice(0, 12)}`;
  const ref = 'refs/heads/' + branch;
  const resolveExisting = () => git(root, 'for-each-ref', '--format=%(refname) %(objectname)', ref)
    .split('\n').find(line => line.startsWith(ref + ' '))?.slice(ref.length + 1);
  const assertEquivalent = sha => {
    if (git(root, 'show', '-s', '--format=%P %T', sha) !== `${baseSha} ${tree}`) {
      throw new Error('Release branch already contains a different candidate');
    }
    return { status: 'existing', branch, sha, files };
  };
  const existing = resolveExisting();
  if (existing) return assertEquivalent(existing);

  git(root, 'commit', '-m', `Publish lesson for ${studentId} on ${date}`, '-m', `Publication input SHA-256: ${inputHash}`);
  const sha = git(root, 'rev-parse', 'HEAD');
  if (git(root, 'show', '-s', '--format=%P %T', sha) !== `${baseSha} ${tree}`) {
    throw new Error('Release commit differs from the verified staged tree');
  }
  try {
    git(root, 'update-ref', ref, sha, '0'.repeat(40));
  } catch (error) {
    const concurrent = resolveExisting();
    if (concurrent) return assertEquivalent(concurrent);
    throw error;
  }
  return { status: 'created', branch, sha, files };
}

export async function previewRelease({ repository = process.cwd(), manifestPath, validate = false, commit = false, openPr = false }) {
  const candidate = await prepareCandidate(manifestPath);
  const { studentId, date } = candidate.manifest;
  const source = git(repository, 'rev-parse', '--show-toplevel');
  git(source, 'fetch', '--no-tags', 'origin', 'refs/heads/main:refs/remotes/origin/main');
  const baseSha = git(source, 'rev-parse', 'refs/remotes/origin/main^{commit}');
  if (!shaPattern.test(baseSha)) throw new Error('Cannot resolve current main');
  const temp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'lesson-release-')));
  const root = path.join(temp, 'worktree');
  let primaryError;
  try {
    prepareWorktree(source, root, baseSha, studentId);
    const intent = await writeCandidate(root, candidate);
    const args = [studentId, date, '--intent', intent];
    const dryRun = canonical(root, 'scripts/publish-lesson.mjs', ...args, '--dry-run');
    const blockers = publicationBlockers(dryRun);
    const result = { student: studentId, date, baseSha, intentHash: candidate.intentHash,
      inputHash: candidate.inputHash, status: blockers.length ? 'blocked' : 'ready',
      blockers, preflight: dryRun, validation: null };
    // Report why the canonical publisher stopped before running any apply step.
    if (blockers.length || (!validate && !commit && !openPr)) return result;
    const applied = canonical(root, 'scripts/publish-lesson.mjs', ...args);
    requireReady(applied);
    if (applied.rolledBack || !applied.verification) throw new Error('Canonical postflight not confirmed');
    const contract = JSON.parse(await fs.readFile(path.join(root, 'students', studentId, 'student-contract.json'), 'utf8'));
    let stage04 = null;
    if (contract.practice.config !== null) {
      if (!candidate.stage04) throw new Error('This cabinet needs a reviewed Stage 04 result');
      verifyStage04Mastery(JSON.parse(candidate.stage04.toString('utf8')), JSON.parse(candidate.intent.toString('utf8')));
      const analysis = path.join(temp, 'stage-04.json');
      await fs.writeFile(analysis, candidate.stage04);
      stage04 = canonical(root, 'pipeline/practice/run-stage-04.mjs',
        '--student', studentId, '--date', date, '--analysis', analysis);
      if (!['ready', 'noop'].includes(stage04.status) || stage04.rolledBack) throw new Error('Stage 04 needs review');
    } else if (candidate.stage04) throw new Error('This cabinet has Stage 04 disabled');
    const browser = canonical(root, 'scripts/ci/lesson-browser-qa.mjs', '--student', studentId, '--date', date, '--require-intent');
    const replay = canonical(root, 'scripts/publish-lesson.mjs', ...args, '--dry-run');
    requireReady(replay);
    if (replay.changedFiles.length) throw new Error('Publication replay still proposes changes');
    result.validation = { publisher: applied.verification, stage04, browser, replayChangedFiles: replay.changedFiles };
    if (commit || openPr) {
      // The public branch can advance while browser tests run. Restart against its new base.
      git(source, 'fetch', '--no-tags', 'origin', 'refs/heads/main:refs/remotes/origin/main');
      if (git(source, 'rev-parse', 'refs/remotes/origin/main^{commit}') !== baseSha) {
        throw new Error('Main advanced during validation. Rebuild the release from the current base.');
      }
      const studentPrefix = `students/${studentId}/`;
      const canonicalWrites = [...applied.changedFiles, ...(stage04?.changedFiles ?? [])];
      if (canonicalWrites.some(file => typeof file !== 'string' || !file.startsWith(studentPrefix))) {
        throw new Error('Canonical publication proposes changes outside the student directory');
      }
      const declaredPaths = [intent, ...canonicalWrites,
        ...candidate.files.map(entry => studentPrefix + entry.destination)];
      if (candidate.browserScenarios) declaredPaths.push(`scripts/ci/lesson-browser-scenarios/${studentId}/${date}.json`);
      result.commit = prepareReleaseCommit({ root, baseSha, studentId, date, inputHash: candidate.inputHash, declaredPaths });
      if (openPr) result.pullRequest = await openReleasePullRequest(source, result);
    }
    return result;
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    const cleanupErrors = [];
    try {
      if (await fs.stat(root).catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return null;
      })) git(source, 'worktree', 'remove', '--force', root);
    } catch (error) {
      cleanupErrors.push(error);
    }
    try {
      await fs.rm(temp, { recursive: true, force: true });
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (cleanupErrors.length) {
      throw new AggregateError(primaryError ? [primaryError, ...cleanupErrors] : cleanupErrors,
        'Release worktree cleanup failed');
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    manifest: { type: 'string' }, validate: { type: 'boolean' }, commit: { type: 'boolean' }, 'open-pr': { type: 'boolean' }
  } });
  if (!values.manifest) throw new Error('--manifest is required');
  const report = await previewRelease({ manifestPath: values.manifest, validate: values.validate, commit: values.commit, openPr: values['open-pr'] });
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.status === 'ready' ? 0 : 1;
}

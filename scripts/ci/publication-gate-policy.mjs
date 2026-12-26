const shaPattern = /^[a-f0-9]{40}$/;
const completed = 'completed';
const dashboardPath = '.github/workflows/student-dashboard-tests.yml';
const deployPath = '.github/workflows/deploy-student-static.yml';
const fixturePath = '.github/workflows/diagnostic-artifact-fixture.yml';
const mathmlPath = '.github/workflows/mathml-layout-regression.yml';
const heatmapPath = '.github/workflows/heatmap-browser-audit.yml';

const requiredJobs = {
  [dashboardPath]: ['change scope', 'merge gate'],
  [deployPath]: ['verify deployment builder', 'deploy to VPS'],
  [fixturePath]: [
    'Passing check survives diagnostic upload failure', 'Failing check remains a functional failure',
    'Diagnostic artifact fixture gate'
  ],
  [mathmlPath]: [
    'MathML CSS inventory and publication guard',
    ...Array.from({ length: 6 }, (_, index) => `MathML browser shard ${index}`)
  ],
  [heatmapPath]: [
    ...Array.from({ length: 4 }, (_, index) => `browser (${index})`), 'parity-gate'
  ],
  '.github/workflows/lesson-publication-qa.yml': ['Lesson contract and browser fixtures'],
  '.github/workflows/publication-impact-shadow.yml': ['Impact manifest (shadow)']
};

// A skipped matrix job loses its numeric suffix. Only the matching successful
// scope gate can certify that the complete PDF exception was applied.
function skippedPdfJobs(path, jobs) {
  const ok = name => jobs.some(j => j.name === name && j.conclusion === 'success');
  const skipped = name => jobs.some(j => j.name === name && j.conclusion === 'skipped');
  if (path === mathmlPath && ok('MathML change scope') && ok('MathML scope gate') &&
      skipped('MathML CSS inventory and publication guard')) {
    const browser = jobs.find(j => j.conclusion === 'skipped' && /^MathML browser shard (?:0|\$\{\{ matrix\.shard \}\})$/.test(j.name));
    if (browser) return ['MathML CSS inventory and publication guard', browser.name];
  }
  if (path === heatmapPath && ok('Heatmap change scope') && ok('parity-gate')) {
    const browser = ['browser','browser (0)'].find(skipped);
    if (browser) return [browser];
  }
  return [];
}

function expectedJobs(path, names) {
  if (path === mathmlPath && (names.has('MathML change scope') || names.has('MathML scope gate'))) {
    return ['MathML change scope', 'MathML CSS inventory and publication guard', 'MathML browser shard 0', 'MathML scope gate'];
  }
  if (path === heatmapPath && names.has('Heatmap change scope')) {
    return ['Heatmap change scope', 'browser (0)', 'parity-gate'];
  }
  return requiredJobs[path] ?? [];
}

function expectedConclusion(path, job) {
  if (path === dashboardPath && job.conclusion === 'skipped' && !requiredJobs[dashboardPath].includes(job.name)) {
    // The existing fail-closed Dashboard gate has verified the light/heavy rules.
    return 'skipped';
  }
  if (path === deployPath && job.name === 'deploy to VPS') return 'skipped';
  if (path === fixturePath && job.name === 'Failing check remains a functional failure') return 'failure';
  return 'success';
}

function identityMatch(run, identity) {
  return run.event === 'pull_request' && run.head_sha === identity.headSha &&
    run.repository?.id === identity.repoId && run.head_repository?.id === identity.repoId &&
    run.pull_requests?.some(pr => pr.number === identity.prNumber &&
      pr.base?.ref === identity.baseRef && pr.base?.sha === identity.baseSha &&
      pr.head?.sha === identity.headSha);
}

function evaluateJobs(path, run, snapshot) {
  if (!snapshot || snapshot.attempt !== run.run_attempt || !Array.isArray(snapshot.jobs) ||
      !snapshot.jobs.length || snapshot.jobs.length !== snapshot.count) return ['missing job attempt evidence'];
  const names = new Set(snapshot.jobs.map(job => job.name));
  const issues = [];
  if (names.size !== snapshot.jobs.length) issues.push('duplicate job names');
  const pdfSkips = skippedPdfJobs(path, snapshot.jobs);
  for (const name of expectedJobs(path, names)) {
    if (pdfSkips.length && ['MathML browser shard 0','browser (0)'].includes(name)) continue;
    if (!names.has(name)) issues.push(`missing job: ${name}`);
  }
  for (const job of snapshot.jobs) {
    if (job.run_id !== run.id || job.status !== completed) issues.push(`unverified job: ${job.name}`);
    else {
      const expected = pdfSkips.includes(job.name) ? 'skipped' : expectedConclusion(path, job);
      if (job.conclusion !== expected) issues.push(`${job.name}: ${job.conclusion ?? 'unknown'}; expected ${expected}`);
    }
  }
  return issues;
}

export function combineJobAttempts(run, attempts) {
  if (!Array.isArray(attempts) || attempts.length !== run.run_attempt) {
    throw new Error('Missing workflow attempt history');
  }
  const latest = new Map();
  for (const [index, attempt] of attempts.entries()) {
    if (attempt.attempt !== index + 1 || !Array.isArray(attempt.jobs) ||
        !attempt.jobs.length || attempt.count !== attempt.jobs.length ||
        new Set(attempt.jobs.map(job => job.name)).size !== attempt.jobs.length ||
        attempt.jobs.some(job => job.run_id !== run.id || job.status !== completed)) {
      throw new Error('Incomplete workflow attempt history');
    }
    for (const job of attempt.jobs) latest.set(job.name, job);
  }
  return { attempt: run.run_attempt, count: latest.size, jobs: [...latest.values()] };
}

export function evaluatePublicationGate({ identity, expectedPaths, runs, jobSnapshots }) {
  if (!identity || !Number.isSafeInteger(identity.repoId) || !Number.isSafeInteger(identity.prNumber) ||
      !shaPattern.test(identity.baseSha ?? '') || !shaPattern.test(identity.headSha ?? '') ||
      identity.baseRef !== 'main' ||
      !Array.isArray(expectedPaths) || !expectedPaths.length || !Array.isArray(runs) || !(jobSnapshots instanceof Map)) {
    return { status: 'blocked', errors: ['incomplete PR or workflow evidence'], checks: [] };
  }
  if (!expectedPaths.includes(dashboardPath) || !expectedPaths.includes('.github/workflows/mathml-layout-regression.yml')) {
    return { status: 'blocked', errors: ['plan omitted an unconditional workflow'], checks: [] };
  }
  const exactHeadRuns = runs.filter(run => run.head_sha === identity.headSha && run.event === 'pull_request');
  const paths = [...new Set([...expectedPaths, ...exactHeadRuns.map(run => run.path)])].sort();
  const checks = paths.map(path => {
    const candidates = exactHeadRuns.filter(run => run.path === path && identityMatch(run, identity));
    if (!candidates.length) return { path, status: 'pending', reason: 'run for the exact PR base and head missing' };
    if (candidates.some(run => !Number.isSafeInteger(run.id) || !Number.isSafeInteger(run.run_attempt))) {
      return { path, status: 'blocked', reason: 'malformed run identity' };
    }
    const newest = candidates.sort((a, b) => b.id - a.id || b.run_attempt - a.run_attempt)[0];
    const verdict = { path, runId: newest.id, attempt: newest.run_attempt };
    if (newest.status !== completed) return { ...verdict, status: 'pending', reason: newest.status };
    if (newest.conclusion !== 'success') return { ...verdict, status: 'blocked', reason: newest.conclusion ?? 'unknown' };
    const errors = evaluateJobs(path, newest, jobSnapshots.get(newest.id));
    return errors.length ? { ...verdict, status: 'blocked', errors } : { ...verdict, status: 'success' };
  });
  const errors = checks.filter(check => check.status === 'blocked');
  const pending = checks.some(check => check.status === 'pending');
  return { status: errors.length ? 'blocked' : pending ? 'pending' : 'success', errors, checks };
}

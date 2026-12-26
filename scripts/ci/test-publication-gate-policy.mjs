import test from 'node:test';
import assert from 'node:assert/strict';
import { combineJobAttempts, evaluatePublicationGate } from './publication-gate-policy.mjs';
import { assertCurrentRefs, expectedPullRequestWorkflows } from './publication-gate-evidence.mjs';

const dashboard = '.github/workflows/student-dashboard-tests.yml';
const mathml = '.github/workflows/mathml-layout-regression.yml';
const heatmap = '.github/workflows/heatmap-browser-audit.yml';
const specialized = '.github/workflows/pilot.yml';
const identity = { repoId: 31, prNumber: 40, baseRef: 'main', headSha: 'a'.repeat(40), baseSha: 'b'.repeat(40) };

function run(path, id) {
  return { path, id, head_sha: identity.headSha, status: 'completed', conclusion: 'success',
    event: 'pull_request', run_attempt: 1, repository: { id: 31 }, head_repository: { id: 31 },
    pull_requests: [{ number: 40, head: { sha: identity.headSha }, base: { ref: 'main', sha: identity.baseSha } }] };
}

function snapshot(runId, names) {
  return { count: names.length, attempt: 1,
    jobs: names.map(name => ({ name, run_id: runId, status: 'completed', conclusion: 'success' })) };
}

function fixture() {
  const expectedPaths = [dashboard, mathml, heatmap];
  const runs = expectedPaths.map((file, index) => run(file, index + 10));
  const jobs = [
    ['change scope', 'merge gate', 'dashboard / example'],
    ['MathML CSS inventory and publication guard', ...Array.from({ length: 6 }, (_, index) => `MathML browser shard ${index}`)],
    [...Array.from({ length: 4 }, (_, index) => `browser (${index})`), 'parity-gate']
  ];
  return { identity, expectedPaths, runs, jobSnapshots: new Map(jobs.map((names, index) =>
    [index + 10, snapshot(index + 10, names)])) };
}

test('retains the existing Dashboard gate and explicit normal light skips', () => {
  const input = fixture();
  input.jobSnapshots.get(10).jobs[2].conclusion = 'skipped';
  assert.equal(evaluatePublicationGate(input).status, 'success');
  input.jobSnapshots.get(10).jobs[1].conclusion = 'skipped';
  assert.equal(evaluatePublicationGate(input).status, 'blocked');
});

test('missing expected checks, wrong base, and stale attempts cannot pass', () => {
  const input = fixture();
  input.runs[1].pull_requests[0].base.sha = 'c'.repeat(40);
  assert.equal(evaluatePublicationGate(input).status, 'pending');
  const stale = fixture();
  stale.runs[0].run_attempt = 2;
  assert.equal(evaluatePublicationGate(stale).status, 'blocked');
  const missing = fixture();
  missing.expectedPaths = [mathml, heatmap];
  assert.equal(evaluatePublicationGate(missing).status, 'blocked');
});

test('failed or still-running newer attempts take precedence over a prior pass', () => {
  const input = fixture();
  const newer = { ...run(dashboard, 14), status: 'in_progress' };
  input.runs.push(newer);
  assert.equal(evaluatePublicationGate(input).status, 'pending');
  newer.status = 'completed';
  newer.conclusion = 'cancelled';
  assert.equal(evaluatePublicationGate(input).status, 'blocked');
});

test('checks named shards and every observed specialized result', () => {
  const input = fixture();
  const math = input.jobSnapshots.get(11);
  math.jobs.pop();
  math.count--;
  assert.equal(evaluatePublicationGate(input).status, 'blocked');
  const more = fixture();
  more.runs.push({ ...run(specialized, 15), conclusion: 'failure' });
  assert.equal(evaluatePublicationGate(more).status, 'blocked');
  more.runs.pop();
  more.expectedPaths.push(specialized);
  assert.equal(evaluatePublicationGate(more).status, 'pending');
});

test('requires the scope and stable gates when only a cabinet browser job runs', () => {
  const input = fixture();
  input.jobSnapshots.set(11, snapshot(11, [
    'MathML change scope', 'MathML CSS inventory and publication guard', 'MathML browser shard 0', 'MathML scope gate'
  ]));
  input.jobSnapshots.set(12,snapshot(12,['Heatmap change scope','browser (0)','parity-gate']));
  assert.equal(evaluatePublicationGate(input).status, 'success');
  for (const id of [11,12]) {
    const jobs = input.jobSnapshots.get(id);
    const gate = jobs.jobs.pop();
    jobs.count--;
    assert.equal(evaluatePublicationGate(input).status, 'blocked');
    jobs.jobs.push(gate);
    jobs.count++;
    gate.conclusion='skipped';
    assert.equal(evaluatePublicationGate(input).status, 'blocked');
    gate.conclusion='success';
  }
});

test('selects workflows using the target branch and complete changed paths', () => {
  const definitions = [
    { path: dashboard, on: { pull_request: {} } },
    { path: mathml, on: ['pull_request', 'workflow_dispatch'] },
    { path: heatmap, on: { pull_request: { branches: ['main'], paths: ['students/**/site/*.html', '!students/**/draft.html'] } } },
    { path: specialized, on: { pull_request: { 'paths-ignore': ['docs/**'] } } },
    { path: 'push.yml', on: 'push' }
  ];
  const expected = (files, ref = 'main') => expectedPullRequestWorkflows(definitions, files, ref);
  assert.deepEqual(expected(['docs/roadmap.md']), [mathml, dashboard].sort());
  assert.deepEqual(expected(['students/example/site/draft.html']), [mathml, dashboard, specialized].sort());
  assert.deepEqual(expected(['students/example/chemistry/site/01.12.26.html']), [heatmap, mathml, dashboard, specialized].sort());
  assert.deepEqual(expected(['students/example/site/01.12.26.html'], 'release'), [mathml, dashboard, specialized].sort());
  assert.throws(() => expectedPullRequestWorkflows([
    { path: specialized, on: { pull_request: { types: ['closed'] } } }
  ], ['docs/a.md'], 'main'), /Unsupported pull_request trigger/);
});

test('a successful focused retry retains the successful sibling jobs from prior attempts', () => {
  const input = fixture();
  const heatmapRun = input.runs[2];
  heatmapRun.run_attempt = 2;
  const first = input.jobSnapshots.get(12);
  first.jobs[1].conclusion = 'failure';
  first.jobs[4].conclusion = 'failure';
  const second = snapshot(12, ['browser (1)', 'parity-gate']);
  second.attempt = 2;
  input.jobSnapshots.set(12, combineJobAttempts(heatmapRun, [first, second]));
  assert.equal(evaluatePublicationGate(input).status, 'success');
  assert.throws(() => combineJobAttempts(heatmapRun, [second]), /Missing workflow attempt history/);
});

test('verifies live branch refs independently of the PR projection', async () => {
  const pr = { head: { ref: 'infra/publication' } };
  const makeRef = (ref, sha) => ({ ref: 'refs/heads/' + ref, object: { type: 'commit', sha } });
  const refs = {
    '/git/ref/heads/main': makeRef('main', identity.baseSha),
    '/git/ref/heads/infra/publication': makeRef('infra/publication', identity.headSha)
  };
  const github = async route => refs[route];
  await assertCurrentRefs(github, pr, identity);
  refs['/git/ref/heads/infra/publication'].object.sha = 'c'.repeat(40);
  await assert.rejects(assertCurrentRefs(github, pr, identity), /live branch/);
  refs['/git/ref/heads/main'].object.sha = 'd'.repeat(40);
  await assert.rejects(assertCurrentRefs(github, pr, identity), /live main branch/);
});

test('PDF skips require successful scope gates and the complete skip set', () => {
  const input = fixture();
  const math = snapshot(11,['MathML change scope','MathML CSS inventory and publication guard',
    'MathML browser shard ${{ matrix.shard }}','MathML scope gate']);
  const heat = snapshot(12,['Heatmap change scope','browser','parity-gate']);
  input.jobSnapshots.set(11, math);
  input.jobSnapshots.set(12, heat);
  math.jobs[1].conclusion = math.jobs[2].conclusion = heat.jobs[1].conclusion = 'skipped';
  assert.equal(evaluatePublicationGate(input).status,'success');
  for (const job of [math.jobs[3], heat.jobs[2], math.jobs[0], heat.jobs[0]]) {
    job.conclusion = 'skipped';
    assert.equal(evaluatePublicationGate(input).status,'blocked');
    job.conclusion = 'success';
  }
  math.jobs[1].conclusion = 'success';
  assert.equal(evaluatePublicationGate(input).status,'blocked');
});

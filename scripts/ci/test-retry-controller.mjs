import test from 'node:test';
import assert from 'node:assert/strict';
import { planRetry, retryOnce } from './retry-controller.mjs';

const repoId = 29;
const head = 'a'.repeat(40);
const base = 'b'.repeat(40);
const repo = { id: repoId };
const id = 100;
const error = '##[error]Failed to CreateArtifact: Failed to make request after 5 attempts: Request timeout: /twirp/github.actions.results.api.v1.ArtifactService/CreateArtifact';
const uploadStep = {
  name: 'Run actions/upload-artifact@v4', conclusion: 'failure',
  started_at: '2026-12-08T16:11:01Z', completed_at: '2026-12-08T16:11:29Z'
};
const passedStep = { name: 'Verify every canonical skill in each cabinet', conclusion: 'success' };
const job = { id: 11, run_id: id, name: 'browser (0)', status: 'completed', conclusion: 'failure',
  steps: [passedStep, uploadStep] };
const gate = { id: 12, run_id: id, name: 'parity-gate', status: 'completed', conclusion: 'failure',
  steps: [{ name: 'Run test "failure" = success', conclusion: 'failure' }] };

function fixture(attempt = 1) {
  const calls = [];
  const run = { id, head_sha: head, head_branch: 'lesson/example', run_attempt: attempt,
    status: 'completed', conclusion: 'failure', path: '.github/workflows/heatmap-browser-audit.yml',
    event: 'pull_request', repository: repo, head_repository: repo,
    pull_requests: [{ number: 30, base: { ref: 'main', sha: base } }] };
  const pr = { number: 30, state: 'open', draft: false,
    head: { sha: head, ref: 'lesson/example', repo }, base: { ref: 'main', sha: base, repo } };
  const evidence = { jobs: [job, gate], total_count: 2, log: `2026-12-08T16:11:10.1234567Z ${error}` };
  const api = {
    run: async runId => { assert.equal(runId, id); return run; },
    pr: async number => { assert.equal(number, 30); return pr; },
    workflowBlob: async sha => { assert.ok(sha === base || sha === head); return base; },
    jobs: async (runId, tryNumber) => {
      assert.equal(runId, id);
      assert.equal(tryNumber, attempt);
      return evidence;
    },
    jobLog: async jobId => { assert.equal(jobId, job.id); return evidence.log; },
    rerunFailedJobs: async runId => calls.push(runId)
  };
  return { api, repoId, expected: { id, head, attempt }, run, pr, evidence, calls };
}

test('retries eligible failed jobs with exact evidence and bounded backoff', async () => {
  for (const [attempt, delay] of [[1, 30], [2, 60]]) {
    const input = fixture(attempt);
    const sleeps = [];
    assert.deepEqual(await retryOnce({ ...input, wait: async ms => sleeps.push(ms) }), {
      retry: true, reason: 'artifact-service-timeout', delaySeconds: delay
    });
    assert.deepEqual(sleeps, [delay * 1000]);
    assert.deepEqual(input.calls, [id]);
  }
});

test('rejects exhausted, stale, closed, forked or cancelled runs', async () => {
  const exhausted = fixture(3);
  assert.equal((await planRetry(exhausted)).retry, false);
  for (const mutate of [
    f => { f.run.conclusion = 'cancelled'; },
    f => { f.run.head_repository = { id: 99 }; },
    f => { f.pr.head.sha = 'c'.repeat(40); },
    f => { f.pr.base.sha = 'c'.repeat(40); },
    f => { f.pr.draft = true; },
    f => { f.pr.state = 'closed'; },
    f => { f.api.workflowBlob = async sha => sha; }
  ]) {
    const input = fixture();
    mutate(input);
    assert.equal((await retryOnce(input)).retry, false);
    assert.deepEqual(input.calls, []);
  }
});

test('does not retry functional failures, unexpected check failures or ambiguous evidence', async () => {
  for (const mutate of [
    evidence => { evidence.total_count += 1; },
    evidence => { evidence.jobs = [{ ...job, steps: [{ ...passedStep, conclusion: 'failure' }, uploadStep] }, gate]; },
    evidence => { evidence.jobs = [job, { ...gate, steps: [{ name: 'Set up job', conclusion: 'failure' }] }]; },
    evidence => { evidence.jobs = [{ ...job, steps: [passedStep, { ...uploadStep, name: 'Unknown' }] }, gate]; },
    evidence => { evidence.log = `2026-12-08T16:10:10.1234567Z ${error}`; },
    evidence => { evidence.log += '\n2026-12-08T16:11:11Z ##[error]unexpected second failure'; },
    evidence => { evidence.log = 'Invalid log format'; }
  ]) {
    const input = fixture();
    mutate(input.evidence);
    assert.equal((await retryOnce(input)).retry, false);
    assert.deepEqual(input.calls, []);
  }
});

test('checks the current attempt and PR head again after the delay', async () => {
  const input = fixture();
  const decision = await retryOnce({
    ...input,
    wait: async () => { input.run.run_attempt++; }
  });
  assert.equal(decision.reason, 'run-changed-during-backoff');
  assert.deepEqual(input.calls, []);
});

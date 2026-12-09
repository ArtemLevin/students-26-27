import assert from 'node:assert/strict';
import test from 'node:test';
import { observePublicationShadow, shadowPullRequest } from './publication-gate-shadow.mjs';

const sha = 'a'.repeat(40);
const baseSha = 'b'.repeat(40);
const repo = { id: 21, full_name: 'owner/repo' };
const pr = { number: 38, base: { ref: 'main', sha: baseSha }, head: { sha } };
const event = {
  repository: repo,
  workflow_run: {
    name: 'Publication impact shadow', event: 'pull_request', status: 'completed',
    repository: repo, head_repository: repo, head_sha: sha, pull_requests: [pr]
  }
};
const pullRequest = { repository: repo.full_name, number: 38, sha, baseSha };

test('selects only the exact main PR belonging to the observed same-repository run', () => {
  assert.deepEqual(shadowPullRequest(event), { pullRequest });
  for (const [changes, reason] of [
    [{ event: 'push' }, 'not-a-completed-pr-impact-run'],
    [{ head_repository: { id: 22 } }, 'not-a-same-repository-pr'],
    [{ pull_requests: [] }, 'missing-or-ambiguous-exact-pr'],
    [{ pull_requests: [pr, { ...pr, number: 39 }] }, 'missing-or-ambiguous-exact-pr'],
    [{ pull_requests: [{ ...pr, head: { sha: baseSha } }] }, 'missing-or-ambiguous-exact-pr']
  ]) assert.equal(shadowPullRequest({ ...event, workflow_run: { ...event.workflow_run, ...changes } }).reason, reason);
});

test('rejects a head that advanced while fetching and does not start watching it', async () => {
  const observed = await observePublicationShadow({
    event, fetchHead: async number => {
      assert.equal(number, 38);
      return baseSha;
    },
    collect: async () => assert.fail('must not fetch CI for a different head')
  });
  assert.deepEqual(observed, { status: 'unavailable', reason: 'pr-head-advanced', pullRequest });
});

test('records the verdict without promoting a failed or stale run', async () => {
  const observed = await observePublicationShadow({
    event, fetchHead: async () => sha, collect: async () => ({
      status: 'blocked', identity: { prNumber: 38, headSha: sha, baseSha }, errors: ['workflow failed']
    })
  });
  assert.deepEqual(observed, { status: 'blocked', identity: { prNumber: 38, headSha: sha, baseSha }, errors: ['workflow failed'], pullRequest });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { openReleasePullRequest, waitForReleaseCI } from '../publication-release-pr.mjs';

const repository = 'example/students';
const baseSha = 'a'.repeat(40);
const sha = 'b'.repeat(40);
const inputHash = 'c'.repeat(64);
const branch = 'publication/example/2026-12-03-cccccccccccc-aaaaaaaaaaaa';
const remoteRef = 'refs/heads/' + branch;
const release = { status: 'ready', baseSha, student: 'example', date: '2026-12-03',
  intentHash: 'd'.repeat(64), inputHash, validation: { browser: {} },
  commit: { status: 'created', sha, branch } };

function fixture() {
  const calls = [];
  const pull = { state: 'open', draft: false, number: 39,
    head: { sha, ref: branch, repo: { full_name: repository } },
    base: { sha: baseSha, ref: 'main', repo: { full_name: repository } } };
  const refs = new Map([['refs/heads/main', baseSha]]);
  const pulls = [];
  const remote = {
    repository,
    async readRefs(ref) { assert.equal(ref, remoteRef); return new Map(refs); },
    async createBranch(ref, head) { calls.push(['push', ref, head]); refs.set(ref, head); },
    async listPulls(query) {
      assert.equal(query.get('head'), 'example:' + branch);
      assert.equal(query.get('base'), 'main');
      return [...pulls];
    },
    async createPull(body) { calls.push(['pr', body]); pulls.push(pull); return pull; }
  };
  return { remote, refs, pulls, pull, calls };
}

test('publishes the pinned commit once and reuses the same pull request', async () => {
  const state = fixture();
  const first = await openReleasePullRequest('/', release, state.remote);
  assert.deepEqual(first, { status: 'opened', sha, baseSha, repository, number: 39, url: 'https://github.com/example/students/pull/39' });
  assert.deepEqual(state.calls[0], ['push', remoteRef, sha]);
  assert.equal(state.calls[1][1].head, branch);
  assert.match(state.calls[1][1].body, new RegExp(inputHash));
  const second = await openReleasePullRequest('/', release, state.remote);
  assert.deepEqual(second, { ...first, status: 'existing' });
  assert.equal(state.calls.length, 2);
});

test('rejects a stale base or an unrelated remote branch before writing', async () => {
  const stale = fixture();
  stale.refs.set('refs/heads/main', sha);
  await assert.rejects(openReleasePullRequest('/', release, stale.remote), /Main advanced/);
  assert.deepEqual(stale.calls, []);
  const conflict = fixture();
  conflict.refs.set(remoteRef, baseSha);
  await assert.rejects(openReleasePullRequest('/', release, conflict.remote), /different commit/);
  assert.deepEqual(conflict.calls, []);
});

test('does not open a PR if main advances after the branch reaches GitHub', async () => {
  const state = fixture();
  state.remote.createBranch = async (ref, head) => {
    state.refs.set(ref, head);
    state.refs.set('refs/heads/main', sha);
  };
  await assert.rejects(openReleasePullRequest('/', release, state.remote), /Main advanced/);
  assert.deepEqual(state.pulls, []);
});

test('recovers a duplicate create response after a matching PR was opened', async () => {
  const state = fixture();
  state.remote.createPull = async () => {
    state.pulls.push(state.pull);
    throw new Error('duplicate create');
  };
  assert.equal((await openReleasePullRequest('/', release, state.remote)).status, 'existing');
});

test('reports the actual PR number if GitHub moved its base during creation', async () => {
  const state = fixture();
  state.pull.base.sha = sha;
  await assert.rejects(openReleasePullRequest('/', release, state.remote), /PR #39 has an advanced base/);
});

test('no-op and invalid validation results send no requests', async () => {
  assert.deepEqual(await openReleasePullRequest('/', { ...release, commit: { status: 'noop' } }), { status: 'noop' });
  await assert.rejects(openReleasePullRequest('/', { ...release, validation: null }), /validated release/);
  await assert.rejects(openReleasePullRequest('/', { ...release, commit: { ...release.commit, branch: 'main' } }),
    /exact validated candidate commit/);
});

test('waits on the same release PR until its checks pass and refuses mismatched evidence', async () => {
  const pullRequest = { repository, number: 39, sha, baseSha };
  const identity = { prNumber: 39, headSha: sha, baseSha };
  const results = [{ status: 'pending', identity }, { status: 'success', identity }];
  let now = 0;
  const settings = { pullRequest, timeoutMs: 100, pollMs: 10,
    clock: () => now, wait: async ms => { now += ms; } };
  const value = await waitForReleaseCI({ ...settings, collect: async input => {
    assert.deepEqual(input, { repository, prNumber: 39, head: sha });
    return results.shift();
  } });
  assert.equal(value.status, 'success');
  assert.equal(now, 10);
  const mismatch = await waitForReleaseCI({ ...settings, collect: async () => ({
    status: 'success', identity: { ...identity, baseSha: sha }
  }) });
  assert.equal(mismatch.status, 'blocked');
});

test('distinguishes failure from waiting too long and re-observes evidence changing during a read', async () => {
  const pullRequest = { repository, number: 39, sha, baseSha };
  const identity = { prNumber: 39, headSha: sha, baseSha };
  let now = 0;
  let attempts = 0;
  const settings = { pullRequest, timeoutMs: 25, pollMs: 10,
    clock: () => now, wait: async ms => { now += ms; } };
  const pending = await waitForReleaseCI({ ...settings, collect: async () => {
    attempts++;
    if (attempts === 1) throw Object.assign(new Error('race'), { code: 'CI_EVIDENCE_CHANGED' });
    return { status: 'pending', identity, checks: [{ status: 'pending' }] };
  } });
  assert.deepEqual(pending, { status: 'pending', reason: 'ci-timeout', checks: [{ status: 'pending' }] });
  assert.equal(attempts, 3);
  assert.equal(now, 25);
  const failure = { status: 'blocked', identity, checks: [{ status: 'failure' }] };
  assert.deepEqual(await waitForReleaseCI({ ...settings, collect: async () => failure }), failure);
});

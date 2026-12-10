import assert from 'node:assert/strict';
import test from 'node:test';
import { assertMergeParents, parseLiveSnapshot, resolveLiveSnapshot } from './mathml-shadow-snapshot.mjs';

const base = '1'.repeat(40);
const prHead = '2'.repeat(40);
const head = '3'.repeat(40);
const env = { MATHML_SHADOW_PR: '967', MATHML_SHADOW_BASE: base, MATHML_SHADOW_PR_HEAD: prHead,
  MATHML_SHADOW_MERGE: head, MATHML_SHADOW_CHROMIUM: '1' };

test('parses only an exact, complete live snapshot and a supported scope', () => {
  assert.deepEqual(parseLiveSnapshot(env), { pr: 967, base, prHead, head, chromium: 1 });
  for (const patch of [
    { MATHML_SHADOW_PR: 'refs/heads/main' },
    { MATHML_SHADOW_MERGE: '' },
    { MATHML_SHADOW_CHROMIUM: '0' },
    { MATHML_SHADOW_BASE: prHead }
  ]) assert.throws(() => parseLiveSnapshot({ ...env, ...patch }));
  assert.throws(() => resolveLiveSnapshot('.', '--upload-pack=not-allowed'), /pull request number/);
});

test('rejects testing the PR head directly, a stale base or switched parents', () => {
  const snapshot = parseLiveSnapshot(env);
  assert.doesNotThrow(() => assertMergeParents(`${base} ${prHead}`, snapshot));
  for (const actual of ['', prHead, `${head} ${prHead}`, `${prHead} ${base}`]) {
    assert.throws(() => assertMergeParents(actual, snapshot), /pinned main and PR head/);
  }
});

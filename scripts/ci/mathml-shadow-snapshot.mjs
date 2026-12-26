import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { changedPaths } from '../../pipeline/student/publish/mathml-css-guard.mjs';
import { mathmlBrowserDiffPlan } from '../../pipeline/student/publish/mathml-browser-plan.mjs';

const sha = /^[a-f0-9]{40}$/;
const prNumber = /^[1-9][0-9]{0,9}$/;
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

export function parseLiveSnapshot({ MATHML_SHADOW_PR: pr, MATHML_SHADOW_BASE: base,
  MATHML_SHADOW_PR_HEAD: prHead, MATHML_SHADOW_MERGE: head, MATHML_SHADOW_CHROMIUM: chromium }) {
  assert.match(pr ?? '', prNumber, 'Expected a pull request number');
  for (const id of [base, prHead, head]) assert.match(id ?? '', sha, 'Expected the exact base, PR head and merge SHA');
  assert.equal(new Set([base, prHead, head]).size, 3, 'Expected distinct snapshot revisions');
  assert.ok(chromium === '1' || chromium === '6', 'Expected one or six Chromium runs');
  return { pr: Number(pr), base, prHead, head, chromium: Number(chromium) };
}

export function assertMergeParents(parents, { base, prHead }) {
  assert.equal(parents, `${base} ${prHead}`, 'Merge revision does not join the pinned main and PR head');
}

export function fetchLiveSnapshot(root, snapshot) {
  // The ref can move while shards are queued. Always fetch the resolved object.
  git(root, 'fetch', '--depth=2', '--filter=blob:none', '--no-tags', 'origin', snapshot.head);
  assertMergeParents(git(root, 'show', '-s', '--format=%P', snapshot.head), snapshot);
}

export function resolveLiveSnapshot(root, pr) {
  assert.match(pr ?? '', prNumber, 'Expected a pull request number');
  const baseRef = 'refs/heads/main';
  const headRef = `refs/pull/${pr}/head`;
  const mergeRef = `refs/pull/${pr}/merge`;
  const refs = new Map(git(root, 'ls-remote', '--refs', 'origin', baseRef, headRef, mergeRef)
    .split('\n').filter(Boolean).map(line => line.split('\t').reverse()));
  const snapshot = parseLiveSnapshot({
    MATHML_SHADOW_PR: pr,
    MATHML_SHADOW_BASE: refs.get(baseRef),
    MATHML_SHADOW_PR_HEAD: refs.get(headRef),
    MATHML_SHADOW_MERGE: refs.get(mergeRef),
    MATHML_SHADOW_CHROMIUM: '6'
  });
  fetchLiveSnapshot(root, snapshot);
  const changed = changedPaths(root, snapshot.base, { head: snapshot.head, includeRenameSources: true });
  const plan = mathmlBrowserDiffPlan({ changed, shardCount: 6 });
  return { ...snapshot, chromium: plan.proposedShards.length, scope: plan.mode };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const snapshot = resolveLiveSnapshot(process.cwd(), process.env.MATHML_SHADOW_PR);
  console.log(JSON.stringify(snapshot));
  if (process.env.GITHUB_OUTPUT) {
    const outputs = { base: snapshot.base, pr_head: snapshot.prHead, merge: snapshot.head, chromium: snapshot.chromium };
    await fs.appendFile(process.env.GITHUB_OUTPUT, Object.entries(outputs).map(([key, value]) => `${key}=${value}\n`).join(''));
  }
}

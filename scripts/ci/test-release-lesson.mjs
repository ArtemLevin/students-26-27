import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { prepareReleaseCommit, previewRelease, publicationBlockers, verifyStage04Mastery } from '../release-lesson.mjs';

const valid = { version: 1, studentId: 'example', date: '2026-12-03', intent: 'intent.json', files: [] };

async function tempManifest(t, manifest) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'release-manifest-test-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const file = path.join(temp, 'manifest.json');
  await fs.writeFile(file, JSON.stringify(manifest));
  return file;
}

test('rejects invalid lesson dates and unsupported manifest fields before reaching Git', async t => {
  for (const manifest of [
    { ...valid, date: '2026-02-29' },
    { ...valid, studentId: '../another-student' },
    { ...valid, stage04: false },
    { ...valid, deploy: true }
  ]) {
    const manifestPath = await tempManifest(t, manifest);
    await assert.rejects(previewRelease({ manifestPath, repository: '/' }), /Invalid release manifest/);
  }
});

test('rejects outputs outside the student and date scope and duplicates', async t => {
  const entry = { source: 'lesson.html', destination: 'site/03.12.26.html' };
  for (const files of [
    [entry, entry],
    [{ ...entry, destination: '../other/site/03.12.26.html' }],
    [{ ...entry, destination: 'site/04.12.26.html' }],
    [{ ...entry, destination: 'site/data/lessons/2026-12-03.lesson.json' }],
    [{ ...entry, replaceFrom: 'not-a-digest' }]
  ]) {
    const manifestPath = await tempManifest(t, { ...valid, files });
    await assert.rejects(previewRelease({ manifestPath, repository: '/' }), /Invalid or duplicate release asset/);
  }
});

test('rejects candidate paths escaping the manifest directory', async t => {
  const manifestPath = await tempManifest(t, { ...valid, intent: '../intent.json' });
  await assert.rejects(previewRelease({ manifestPath, repository: '/' }), /Input files must be relative/);
});

test('Stage 04 levels require the same reviewed exact assessed competency and anchor', () => {
  const outcome = { competencyId: 'math.example', evidenceAnchor: 'assessment', confidence: 'exact' };
  const reviewed = { ...outcome, relation: 'assessed', decision: 'apply' };
  verifyStage04Mastery({ outcomes: [{ ...outcome, level: 2 }] }, { outcomes: [reviewed] });
  verifyStage04Mastery({ outcomes: [outcome] }, { outcomes: [] });
  for (const record of [
    { ...reviewed, relation: 'practiced' }, { ...reviewed, relation: 'touched' },
    { ...reviewed, confidence: 'probable' }, { ...reviewed, decision: 'review' },
    { ...reviewed, evidenceAnchor: 'another-task' }
  ]) {
    assert.throws(() => verifyStage04Mastery({ outcomes: [{ ...outcome, level: 2 }] },
      { outcomes: [record] }), /reviewed exact assessed evidence/);
  }
  assert.throws(() => verifyStage04Mastery({ outcomes: [{ ...outcome, level: 2, confidence: 'high' }] },
    { outcomes: [reviewed] }), /reviewed exact assessed evidence/);
});

test('publisher preflight is ready only when the canonical plan is explicit and clear', () => {
  const ready = { executable: true, reviewItems: [], conflicts: [], warnings: [] };
  assert.deepEqual(publicationBlockers(ready), []);
  assert.deepEqual(publicationBlockers({
    ...ready, executable: false, warnings: ['review this'], reviewItems: [{ id: 'item' }]
  }), ['Canonical plan is not executable', 'Canonical plan has reviewItems', 'Canonical plan has warnings']);
  assert.deepEqual(publicationBlockers({ ...ready, conflicts: null }), ['Invalid canonical plan field: conflicts']);
});

async function releaseCheckout(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'release-commit-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-b', 'main');
  git('config', 'user.name', 'Release Fixture');
  git('config', 'user.email', 'release@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  await fs.writeFile(path.join(root, 'lesson.html'), 'original');
  git('add', 'lesson.html');
  git('commit', '-m', 'base');
  const baseSha = git('rev-parse', 'HEAD');
  git('checkout', '--detach', baseSha);
  return { root, git, baseSha, date: valid.date, studentId: valid.studentId,
    inputHash: 'a'.repeat(64), declaredPaths: ['lesson.html', 'lesson.pdf'] };
}

test('creates one deterministic release commit and reuses an equivalent candidate', async t => {
  const options = await releaseCheckout(t);
  const { root, git, baseSha } = options;
  assert.equal(prepareReleaseCommit(options).status, 'noop');
  await fs.writeFile(path.join(root, 'lesson.html'), 'approved HTML');
  await fs.writeFile(path.join(root, 'lesson.pdf'), 'approved PDF');
  const first = prepareReleaseCommit(options);
  assert.equal(first.status, 'created');
  assert.equal(git('rev-parse', 'main'), baseSha);
  assert.equal(git('show', '-s', '--format=%P', first.sha), baseSha);
  assert.deepEqual(first.files, ['lesson.html', 'lesson.pdf']);
  assert.equal(git('rev-parse', first.branch), first.sha);
  git('checkout', '--detach', baseSha);
  await fs.writeFile(path.join(root, 'lesson.html'), 'approved HTML');
  await fs.writeFile(path.join(root, 'lesson.pdf'), 'approved PDF');
  assert.deepEqual(prepareReleaseCommit(options), { ...first, status: 'existing' });
  git('reset', '--hard', baseSha);
  await fs.writeFile(path.join(root, 'lesson.html'), 'different HTML');
  assert.throws(() => prepareReleaseCommit(options), /different candidate/);
  assert.equal(git('rev-parse', first.branch), first.sha);
});

test('rejects undeclared changes, deletion and staged content before creating a branch', async t => {
  const options = await releaseCheckout(t);
  const { root, git, baseSha } = options;
  await fs.writeFile(path.join(root, 'unrelated.txt'), 'unexpected');
  assert.throws(() => prepareReleaseCommit(options), /Unexpected release checkout changes/);
  await fs.unlink(path.join(root, 'unrelated.txt'));
  await fs.unlink(path.join(root, 'lesson.html'));
  assert.throws(() => prepareReleaseCommit(options), /cannot delete files/);
  git('reset', '--hard', baseSha);
  await fs.writeFile(path.join(root, 'lesson.html'), 'already staged');
  git('add', 'lesson.html');
  assert.throws(() => prepareReleaseCommit(options), /index must be clean/);
  assert.equal(git('for-each-ref', 'refs/heads/publication'), '');
});

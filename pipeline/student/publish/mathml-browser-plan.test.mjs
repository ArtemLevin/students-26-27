import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { mathmlBrowserDiffPlan, mathmlBrowserPlan } from './mathml-browser-plan.mjs';
import { changedPaths } from './mathml-css-guard.mjs';

const pages = [
  'students/second/site/lesson.html',
  'students/first/site/second.html',
  'students/first/site/first.html'
];

function plan(changes, options = {}) {
  return mathmlBrowserPlan({
    root: process.cwd(), changed: changes && new Set(changes), mathPages: pages, shardCount: 6, ...options
  });
}

test('retains the browser controls when a material change selects no HTML', () => {
  const result = plan(['students/first/pdf_docs/lesson.pdf']);
  assert.equal(result.full, false);
  assert.deepEqual(result.shards, Array.from({ length: 6 }, () => []));
  assert.deepEqual(result.proposedShards, [0]);
});

test('preserves the sorted assignments and proposes every nonempty original shard', () => {
  const result = plan(['students/first/site/theme.css', 'students/second/site/lesson.html']);
  assert.equal(result.full, false);
  assert.deepEqual(result.shards, [
    [pages[2]], [pages[1]], [pages[0]], [], [], []
  ]);
  assert.deepEqual(result.proposedShards, [0, 1, 2]);
  const compact = plan(['students/first/site/theme.css', 'students/second/site/lesson.html'], { shardCount: 2 });
  assert.deepEqual(compact.shards, [[pages[2], pages[0]], [pages[1]]]);
});

test('all pages stay eligible for shared runtime, tooling and unavailable revisions', () => {
  for (const changes of [null, ['shared/student-dashboard/atlas.css'], ['design-system/runtime.mjs'],
    ['pipeline/student/publish/mathml-browser-plan.mjs'], ['.github/workflows/mathml-layout-regression.yml']]) {
    const result = plan(changes);
    assert.equal(result.full, true);
    assert.deepEqual(result.shards.flat(), [...pages].sort());
  }
  assert.equal(plan([], { forceFull: true }).full, true);
});

test('adds changed HTML outside the MathML inventory and ignores deleted files', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mathml-browser-plan-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = 'students/third/site/new.html';
  fs.mkdirSync(path.join(root, 'students/third/site'), { recursive: true });
  fs.writeFileSync(path.join(root, file), '<p>New lesson</p>');
  const result = plan([file, 'students/third/site/deleted.html'], { root });
  assert.deepEqual(result.shards.flat(), [file]);
  assert.deepEqual(result.proposedShards, [0]);
});

test('rejects invalid shard counts before making a proposal', () => {
  assert.throws(() => plan([], { shardCount: 0 }), /positive MathML browser shard count/);
});

test('the Git-only plan selects just Chromium controls for identified docs and materials', () => {
  for (const changes of [[], ['docs/PUBLICATION_PIPELINE_V3.md'],
    ['students/first/review_docs/archive/review.md', 'students/first/pdf_docs/lesson.pdf']]) {
    const changed = new Set(changes);
    const diff = mathmlBrowserDiffPlan({ changed, shardCount: 6 });
    assert.deepEqual(diff, { mode: 'control-only', proposedShards: [0] });
    assert.deepEqual(plan(changes).shards.flat(), []);
  }
});

test('the Git-only plan keeps every shard for HTML, runtime, general changes and unknown diffs', () => {
  for (const changes of [null, ['students/first/site/deleted.html'], ['students/first/site/theme.css'],
    ['shared/student-dashboard/atlas.css'], ['design-system/runtime.mjs'], ['pipeline/student/publish/new.mjs'],
    ['.github/workflows/mathml-layout-regression.yml'], ['students/first/images/interactive.svg'],
    ['students/first/site/lesson-registry.js'], ['other/guide.md']]) {
    const diff = mathmlBrowserDiffPlan({ changed: changes && new Set(changes), shardCount: 6 });
    assert.deepEqual(diff, { mode: 'full-matrix', proposedShards: [0, 1, 2, 3, 4, 5] });
  }
});

test('a rename into documentation still exposes the source HTML in the pinned Git diff', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mathml-browser-diff-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const commit = message => git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    'commit', '-qm', message);
  const html = 'students/first/site/lesson.html';
  fs.mkdirSync(path.join(root, 'students/first/site'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs'));
  fs.writeFileSync(path.join(root, html), '<math><mn>2</mn></math>');
  git('init', '-q');
  git('add', '.');
  commit('lesson');
  const base = git('rev-parse', 'HEAD');
  git('mv', html, 'docs/lesson.md');
  commit('rename');
  const changed = changedPaths(root, base, { head: git('rev-parse', 'HEAD'), includeRenameSources: true });
  assert.deepEqual(changed, new Set(['docs/lesson.md', html]));
  assert.equal(mathmlBrowserDiffPlan({ changed, shardCount: 6 }).mode, 'full-matrix');
});

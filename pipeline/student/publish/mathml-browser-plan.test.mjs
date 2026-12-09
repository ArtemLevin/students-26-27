import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { mathmlBrowserPlan } from './mathml-browser-plan.mjs';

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

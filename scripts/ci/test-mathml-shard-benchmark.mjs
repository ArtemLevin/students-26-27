import assert from 'node:assert/strict';
import test from 'node:test';
import { benchmarkDiffMatrix, benchmarkMatrix, compareBenchmark } from './mathml-shard-benchmark.mjs';

const plan = {
  shards: [['students/first/site/lesson.html'], ['students/second/site/lesson.html'], [], [], [], []],
  proposedShards: [0, 1]
};
const matrix = benchmarkMatrix([{ id: 'lesson', plan }]);
const planner = { lesson: { started: 900, finished: 1200 } };
const reportFor = task => {
  const started = task.arm === 'full' ? 1000 : 1250;
  return { task, started, finished: started + 200, checks: task.pages * 4 };
};
const reports = matrix.map(reportFor);

test('compares exact page digests and measures finish time through the planner', () => {
  const result = compareBenchmark(matrix, reports, planner);
  assert.deepEqual(result.lesson, {
    planMs: 300, fullStartedBeforePlanFinished: true,
    full: { jobs: 6, pages: 2, checks: 8, runnerMs: 1200, windowMs: 200, finishFromStartMs: 300 },
    reduced: { jobs: 2, pages: 2, checks: 8, runnerMs: 400, windowMs: 200, finishFromStartMs: 550 }
  });
});

test('rejects missing evidence and a different set of pages', () => {
  assert.throws(() => compareBenchmark(matrix, reports.slice(1), planner), /Missing or unexpected benchmark reports/);
  const changed = reports.map((row, i) => i ? row : { ...row, task: { ...row.task, digest: 'different' } });
  assert.throws(() => compareBenchmark(matrix, changed, planner), /page digest differs/);
  const wrongPlan = benchmarkMatrix([{ id: 'lesson', plan: { ...plan, proposedShards: [0] } }]);
  assert.throws(() => compareBenchmark(wrongPlan, wrongPlan.map(reportFor), planner), /changed page coverage/);
});

test('requires a Chromium control shard for an empty publication scope', () => {
  const empty = { shards: [[], [], [], [], [], []], proposedShards: [] };
  const withoutControl = benchmarkMatrix([{ id: 'docs', plan: empty }]);
  const timing = { docs: { started: 900, finished: 1200 } };
  assert.throws(() => compareBenchmark(withoutControl, withoutControl.map(reportFor), timing), /controls are missing/);
  const withControl = benchmarkMatrix([{ id: 'docs', plan: { ...empty, proposedShards: [0] } }]);
  assert.equal(compareBenchmark(withControl, withControl.map(reportFor), timing).docs.reduced.jobs, 1);
});

test('rejects inconsistent timing between the planner and short matrix', () => {
  assert.throws(() => compareBenchmark(matrix, reports, {}), /Missing planner timing/);
  assert.throws(() => compareBenchmark(matrix, reports, { lesson: { started: 900, finished: 1300 } }),
    /before planning finished/);
});

test('validates the Git-only schedule against the browser reports and protects nonempty scope', () => {
  const full = reports.filter(row => row.task.arm === 'full');
  assert.throws(() => benchmarkDiffMatrix('lesson', [0], full), /scope with pages/);
  assert.throws(() => benchmarkDiffMatrix('lesson', [0, 1], full), /Invalid Git diff shard schedule/);
  assert.throws(() => benchmarkDiffMatrix('lesson', [0, 1, 2, 3, 4, 5], full.slice(1)), /Missing full-matrix page evidence/);
  const expanded = benchmarkDiffMatrix('lesson', [0, 1, 2, 3, 4, 5], full);
  const result = compareBenchmark(expanded, expanded.map(reportFor), planner);
  assert.equal(result.lesson.reduced.checks, 8);
  assert.equal(result.lesson.reduced.jobs, 6);
});

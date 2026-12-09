import assert from 'node:assert/strict';
import test from 'node:test';
import { benchmarkMatrix, compareBenchmark } from './mathml-shard-benchmark.mjs';

const plan = {
  shards: [['students/first/site/lesson.html'], ['students/second/site/lesson.html'], [], [], [], []],
  proposedShards: [0, 1]
};
const matrix = benchmarkMatrix([{ id: 'lesson', plan }]);
const reports = matrix.map(task => ({ task, started: 1000, finished: 1200, checks: task.pages * 4 }));

test('compares the two arms using all nonempty shards and their exact page digests', () => {
  const result = compareBenchmark(matrix, reports);
  assert.deepEqual(result.lesson, {
    full: { jobs: 6, pages: 2, checks: 8, runnerMs: 1200, windowMs: 200 },
    reduced: { jobs: 2, pages: 2, checks: 8, runnerMs: 400, windowMs: 200 }
  });
});

test('rejects missing evidence and a different set of pages', () => {
  assert.throws(() => compareBenchmark(matrix, reports.slice(1)), /Missing or unexpected benchmark reports/);
  const changed = reports.map((row, i) => i ? row : { ...row, task: { ...row.task, digest: 'different' } });
  assert.throws(() => compareBenchmark(matrix, changed), /page digest differs/);
  const wrongPlan = benchmarkMatrix([{ id: 'lesson', plan: { ...plan, proposedShards: [0] } }]);
  assert.throws(() => compareBenchmark(wrongPlan, wrongPlan.map(task =>
    ({ task, started: 1000, finished: 1200, checks: task.pages * 4 }))), /changed page coverage/);
});

test('requires a Chromium control shard for an empty publication scope', () => {
  const empty = { shards: [[], [], [], [], [], []], proposedShards: [] };
  const withoutControl = benchmarkMatrix([{ id: 'docs', plan: empty }]);
  const rows = newMatrix => newMatrix.map(task => ({ task, started: 1000, finished: 1300, checks: 0 }));
  assert.throws(() => compareBenchmark(withoutControl, rows(withoutControl)), /controls are missing/);
  const withControl = benchmarkMatrix([{ id: 'docs', plan: { ...empty, proposedShards: [0] } }]);
  assert.equal(compareBenchmark(withControl, rows(withControl)).docs.reduced.jobs, 1);
});

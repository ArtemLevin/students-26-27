import assert from 'node:assert/strict';
import test from 'node:test';
import { compareInlineReports, needsChromium } from './mathml-inline-shard-benchmark.mjs';

const head = 'a'.repeat(40), base = 'b'.repeat(40);
const plan = { arm: 'inline', shard: 4, changed: new Set(['docs/plan.md']), expectedHead: head, checkoutHead: head };

test('only skips Chromium when this checkout exactly matches and cannot select pages', () => {
  assert.equal(needsChromium(plan), false);
  for (const change of [{ shard: 0 }, { arm: 'full' }, { checkoutHead: base }, { expectedHead: null },
    { changed: null }, { changed: new Set(['students/example/site/lesson.html']) }]) {
    assert.equal(needsChromium({ ...plan, ...change }), true);
  }
});

const fixtures = { docs: { head, base, chromium: 1 } };
const reports = ['full', 'inline'].flatMap(arm => Array.from({ length: 6 }, (_, shard) => ({
  id: 'docs', arm, shard, checkoutHead: head, base, started: 1000, finished: 1200, checks: 0,
  pages: 0, digest: 'c'.repeat(64), runBrowser: arm === 'full' || shard === 0
})));

test('counts successful light jobs and preserves the control browser', () => {
  const summary = compareInlineReports(reports, fixtures).docs;
  assert.equal(summary.full.chromiumJobs, 6);
  assert.equal(summary.inline.jobs, 6);
  assert.equal(summary.inline.chromiumJobs, 1);
});

test('rejects stale checkout evidence, a missing control and pages in omitted shards', () => {
  const modify = (position, change) => reports.map((row, i) => i === position ? { ...row, ...change } : row);
  assert.throws(() => compareInlineReports(modify(11, { checkoutHead: base }), fixtures), /Unexpected checkout/);
  assert.throws(() => compareInlineReports(modify(6, { runBrowser: false }), fixtures), /Unexpected inline browser decision/);
  const altered = modify(11, { pages: 1, checks: 4 });
  altered[5] = { ...altered[5], pages: 1, checks: 4 };
  assert.throws(() => compareInlineReports(altered, fixtures), /Skipped shard contains pages/);
});

test('binds a live comparison to the exact pull request and its head', () => {
  const live = { pr: 967, prHead: 'd'.repeat(40), ...fixtures.docs };
  const samples = reports.map(row => ({ ...row, pr: live.pr, prHead: live.prHead }));
  assert.equal(compareInlineReports(samples, { docs: live }).docs.inline.chromiumJobs, 1);
  samples[7].prHead = base;
  assert.throws(() => compareInlineReports(samples, { docs: live }), /Unexpected PR head/);
});

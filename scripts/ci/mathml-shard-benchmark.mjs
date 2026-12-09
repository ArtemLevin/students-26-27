import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mathmlBrowserPlan } from '../../pipeline/student/publish/mathml-browser-plan.mjs';
import { audit, changedPaths } from '../../pipeline/student/publish/mathml-css-guard.mjs';

const cases = {
  docs: { pr: 974, base: '862c1041186ea5498eadb04b9da838665c9d1779', head: '22dcddb50e35f3b4c496d5cfa09034c3b16eb461' },
  lesson: { pr: 946, base: 'd769df62bca9c68acb30b92f8db50c62455bff43', head: '169a822e6b2adde06b37737828b82b049fdc5c84' }
};
const shardCount = 6;
const output = 'mathml-benchmark';
const browserScript = fileURLToPath(new URL('../../pipeline/student/publish/mathml-layout.browser.mjs', import.meta.url));
const sha256 = files => createHash('sha256').update(JSON.stringify(files)).digest('hex');
const taskKey = task => `${task.case}-${task.arm}-${task.shard}`;
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

export function benchmarkMatrix(plans) {
  return plans.flatMap(({ id, plan }) => plan.shards.flatMap((files, shard) => {
    const input = { case: id, shard, pages: files.length, digest: sha256(files) };
    return [
      { ...input, arm: 'full' },
      ...(plan.proposedShards.includes(shard) ? [{ ...input, arm: 'reduced' }] : [])
    ];
  }));
}

export function compareBenchmark(matrix, reports) {
  assert.ok(matrix.length > 0, 'No benchmark cases');
  const expected = new Map(matrix.map(task => [taskKey(task), task]));
  assert.equal(expected.size, matrix.length, 'Duplicate benchmark task');
  const actual = new Map(reports.map(report => [taskKey(report.task), report]));
  assert.equal(actual.size, reports.length, 'Duplicate benchmark report');
  assert.equal(actual.size, expected.size, 'Missing or unexpected benchmark reports');
  const result = {};
  for (const [key, task] of expected) {
    const report = actual.get(key);
    assert.deepEqual(report?.task, task, 'Shard or page digest differs: ' + key);
    assert.equal(report.checks, task.pages * 4, 'Incomplete browser checks: ' + key);
    assert.ok(Number.isSafeInteger(report.started) && Number.isSafeInteger(report.finished) &&
      report.finished >= report.started, 'Invalid runner timing: ' + key);
  }
  for (const id of new Set(matrix.map(task => task.case))) {
    const full = reports.filter(row => row.task.case === id && row.task.arm === 'full');
    const reduced = reports.filter(row => row.task.case === id && row.task.arm === 'reduced');
    assert.equal(full.length, shardCount, 'Missing full matrix shards: ' + id);
    assert.ok(reduced.length > 0, 'Chromium controls are missing: ' + id);
    const pageShards = rows => rows.filter(row => row.task.pages)
      .map(row => [row.task.shard, row.task.digest]).sort((a, b) => a[0] - b[0]);
    assert.deepEqual(pageShards(reduced), pageShards(full), 'Reduced matrix changed page coverage: ' + id);
    const totals = rows => ({
      jobs: rows.length, pages: rows.reduce((sum, row) => sum + row.task.pages, 0),
      checks: rows.reduce((sum, row) => sum + row.checks, 0),
      runnerMs: rows.reduce((sum, row) => sum + row.finished - row.started, 0),
      windowMs: Math.max(...rows.map(row => row.finished)) - Math.min(...rows.map(row => row.started))
    });
    result[id] = { full: totals(full), reduced: totals(reduced) };
  }
  return result;
}

async function withCase(id, run) {
  const snapshot = cases[id];
  assert.ok(Object.hasOwn(cases, id), 'Unknown benchmark case');
  const source = process.cwd();
  git(source, 'fetch', '--depth=1', '--no-tags', 'origin', 'refs/pull/' + snapshot.pr + '/head');
  assert.equal(git(source, 'rev-parse', 'FETCH_HEAD'), snapshot.head, 'Benchmark PR head moved');
  git(source, 'fetch', '--depth=1', '--no-tags', 'origin', snapshot.base);
  const target = await fs.mkdtemp(path.join(os.tmpdir(), 'mathml-benchmark-'));
  git(source, 'worktree', 'add', '--quiet', '--detach', '--no-checkout', target, snapshot.head);
  try {
    git(target, 'sparse-checkout', 'disable');
    git(target, 'reset', '--quiet', '--hard', 'HEAD');
    const changed = changedPaths(target, snapshot.base);
    assert.ok(changed, 'Benchmark comparison base is unavailable');
    const plan = mathmlBrowserPlan({ root: target, changed, mathPages: audit(target).mathPages, shardCount });
    return await run({ target, plan, snapshot });
  } finally {
    git(source, 'worktree', 'remove', '--force', target);
  }
}

async function writeReport(file, data) {
  await fs.mkdir(output, { recursive: true });
  await fs.writeFile(path.join(output, file), JSON.stringify(data, null, 2) + '\n');
}

async function main(mode) {
  if (mode === 'plan') {
    const plans = [];
    for (const id of Object.keys(cases)) await withCase(id, ({ plan }) => plans.push({ id, plan }));
    const matrix = benchmarkMatrix(plans);
    await writeReport('plan.json', matrix);
    if (process.env.GITHUB_OUTPUT) {
      await fs.appendFile(process.env.GITHUB_OUTPUT, 'matrix=' + JSON.stringify({ include: matrix }) + '\n');
    }
    console.log(JSON.stringify({ cases, matrix }, null, 2));
  } else if (mode === 'run') {
    const task = JSON.parse(process.env.BENCHMARK_TASK);
    const started = process.env.BENCHMARK_STARTED_MS ? Number(process.env.BENCHMARK_STARTED_MS) : Date.now();
    const report = await withCase(task.case, async ({ target, plan, snapshot }) => {
      const expected = benchmarkMatrix([{ id: task.case, plan }]).find(item => taskKey(item) === taskKey(task));
      assert.deepEqual(task, expected, 'Worker and planner disagree about selected pages');
      execFileSync(process.execPath, [browserScript], {
        cwd: target, stdio: 'inherit',
        env: { ...process.env, MATHML_BASE_SHA: snapshot.base, MATHML_SHARD: String(task.shard),
          MATHML_SHARDS: String(shardCount) }
      });
      const file = path.join(target, 'mathml-audit', 'browser-' + task.shard + '.json');
      const browser = JSON.parse(await fs.readFile(file, 'utf8'));
      assert.equal(browser.files, task.pages);
      assert.equal(browser.checks, task.pages * 4);
      assert.deepEqual(browser.blocking, []);
      return { task, checks: browser.checks, started, finished: Date.now() };
    });
    await writeReport('report-' + taskKey(task) + '.json', report);
  } else if (mode === 'compare') {
    const matrix = JSON.parse(await fs.readFile(path.join(output, 'plan.json'), 'utf8'));
    const reportsPath = path.join(output, 'reports');
    const files = await fs.readdir(reportsPath);
    const reports = await Promise.all(files.map(async file => JSON.parse(await fs.readFile(path.join(reportsPath, file), 'utf8'))));
    const summary = compareBenchmark(matrix, reports);
    await writeReport('summary.json', summary);
    console.log(JSON.stringify(summary, null, 2));
    if (process.env.GITHUB_STEP_SUMMARY) {
      const seconds = ms => (ms / 1000).toFixed(1);
      const lines = ['## MathML shard benchmark', '',
        '| Case | Arm | Jobs | Pages | Checks | Runner seconds | Parallel window (s) |',
        '|---|---|---:|---:|---:|---:|---:|'];
      for (const [id, arms] of Object.entries(summary)) for (const [arm, data] of Object.entries(arms)) {
        lines.push(`| ${id} | ${arm} | ${data.jobs} | ${data.pages} | ${data.checks} | ${seconds(data.runnerMs)} | ${seconds(data.windowMs)} |`);
      }
      await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
    }
  } else {
    throw new Error('Expected plan, run or compare');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv[2]);

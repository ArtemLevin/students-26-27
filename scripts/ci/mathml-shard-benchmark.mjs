import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mathmlBrowserDiffPlan, mathmlBrowserPlan } from '../../pipeline/student/publish/mathml-browser-plan.mjs';
import { audit, changedPaths } from '../../pipeline/student/publish/mathml-css-guard.mjs';

const cases = {
  docs: { pr: 974, base: '862c1041186ea5498eadb04b9da838665c9d1779', head: '22dcddb50e35f3b4c496d5cfa09034c3b16eb461' },
  materials: { pr: 945, base: 'd769df62bca9c68acb30b92f8db50c62455bff43', head: 'b47f252a4497b6d1e850b340f030a645849071ed' },
  lesson: { pr: 946, base: 'd769df62bca9c68acb30b92f8db50c62455bff43', head: '169a822e6b2adde06b37737828b82b049fdc5c84' },
  mixed: { pr: 952, base: 'a53af511d91010164268772cbd94b7d4995a6b89', head: '120b6df3292183e3adab82c73658961f39956353' },
  'cross-cabinet': { pr: 942, base: 'c68640cafd244948b60e5721fb50e16d7a22b066', head: '02170773322a667b0325f1a014d41d2a950f65ac' }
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

export function benchmarkDiffMatrix(id, proposedShards, reports) {
  const full = Array.from({ length: shardCount }, (_, shard) => {
    const task = reports.find(({ task }) => task.case === id && task.arm === 'full' && task.shard === shard)?.task;
    assert.ok(task && Number.isSafeInteger(task.pages) && task.pages >= 0 &&
      /^[a-f0-9]{64}$/.test(task.digest), 'Missing full-matrix page evidence: ' + shard);
    return task;
  });
  const controlOnly = proposedShards.length === 1 && proposedShards[0] === 0;
  if (controlOnly) {
    assert.ok(full.every(task => !task.pages), 'Git diff proposed a control shard for a scope with pages');
  } else {
    assert.deepEqual(proposedShards, full.map(task => task.shard), 'Invalid Git diff shard schedule');
  }
  return [...full, ...proposedShards.map(shard => ({ ...full[shard], arm: 'reduced' }))];
}

export function compareBenchmark(matrix, reports, plans) {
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
    const plan = plans[id];
    assert.ok(Number.isSafeInteger(plan?.started) && Number.isSafeInteger(plan.finished) &&
      plan.finished >= plan.started, 'Missing planner timing: ' + id);
    const firstStarted = rows => Math.min(...rows.map(row => row.started));
    const firstFull = firstStarted(full);
    const commonStart = Math.min(plan.started, firstFull);
    assert.ok(firstStarted(reduced) >= plan.finished, 'Reduced matrix started before planning finished: ' + id);
    const totals = rows => {
      const finish = Math.max(...rows.map(row => row.finished));
      return {
        jobs: rows.length, pages: rows.reduce((sum, row) => sum + row.task.pages, 0),
        checks: rows.reduce((sum, row) => sum + row.checks, 0),
        runnerMs: rows.reduce((sum, row) => sum + row.finished - row.started, 0),
        windowMs: finish - firstStarted(rows),
        finishFromStartMs: finish - commonStart
      };
    };
    result[id] = {
      planMs: plan.finished - plan.started,
      fullStartedBeforePlanFinished: firstFull < plan.finished,
      full: totals(full), reduced: totals(reduced)
    };
  }
  return result;
}

function fetchCase(id, metadataOnly = false) {
  assert.ok(Object.hasOwn(cases, id), 'Unknown benchmark case');
  const snapshot = cases[id];
  const source = process.cwd();
  const options = ['--depth=1', '--no-tags', '--no-recurse-submodules'];
  if (metadataOnly) options.push('--filter=blob:none');
  git(source, 'fetch', ...options, 'origin', 'refs/pull/' + snapshot.pr + '/head');
  assert.equal(git(source, 'rev-parse', 'FETCH_HEAD'), snapshot.head, 'Benchmark PR head moved');
  git(source, 'fetch', ...options, 'origin', snapshot.base);
  return snapshot;
}

function diffPlan(root, { base, head }) {
  const changed = changedPaths(root, base, { head, includeRenameSources: true });
  return mathmlBrowserDiffPlan({ changed, shardCount });
}

async function withCase(id, run) {
  const source = process.cwd();
  const snapshot = fetchCase(id);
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
  const id = process.env.BENCHMARK_CASE;
  const method = process.env.BENCHMARK_PLANNER || 'inventory';
  assert.ok(['inventory', 'diff'].includes(method), 'Unknown MathML planning method');
  const started = process.env.BENCHMARK_STARTED_MS ? Number(process.env.BENCHMARK_STARTED_MS) : Date.now();
  if (mode === 'plan') {
    const plan = method === 'diff'
      ? diffPlan(process.cwd(), fetchCase(id, true))
      : await withCase(id, ({ plan }) => plan);
    const matrix = method === 'inventory' ? benchmarkMatrix([{ id, plan }]) : null;
    const plans = { [id]: { started, finished: Date.now() } };
    const input = { method, proposedShards: plan.proposedShards, matrix, plans };
    await writeReport('plan.json', input);
    if (process.env.GITHUB_OUTPUT) {
      await fs.appendFile(process.env.GITHUB_OUTPUT, 'shards=' + JSON.stringify(input.proposedShards) + '\n');
    }
    console.log(JSON.stringify({ case: id, snapshot: cases[id], ...input }, null, 2));
  } else if (mode === 'run') {
    const arm = process.env.BENCHMARK_ARM;
    const shard = Number(process.env.BENCHMARK_SHARD);
    const report = await withCase(id, async ({ target, plan, snapshot }) => {
      if (method === 'diff') plan.proposedShards = diffPlan(target, snapshot).proposedShards;
      const task = benchmarkMatrix([{ id, plan }]).find(item => item.arm === arm && item.shard === shard);
      assert.ok(task, 'Worker and planner disagree about selected pages');
      execFileSync(process.execPath, [browserScript], {
        cwd: target, stdio: 'inherit',
        env: { ...process.env, MATHML_BASE_SHA: snapshot.base, MATHML_SHARD: String(shard),
          MATHML_SHARDS: String(shardCount) }
      });
      const file = path.join(target, 'mathml-audit', 'browser-' + shard + '.json');
      const browser = JSON.parse(await fs.readFile(file, 'utf8'));
      assert.equal(browser.files, task.pages);
      assert.equal(browser.checks, task.pages * 4);
      assert.deepEqual(browser.blocking, []);
      return { task, checks: browser.checks, started, finished: Date.now() };
    });
    await writeReport('report-' + taskKey(report.task) + '.json', report);
  } else if (mode === 'compare') {
    const input = JSON.parse(await fs.readFile(path.join(output, 'plan.json'), 'utf8'));
    assert.equal(input.method, method, 'Planner and comparison method differ');
    const reportsPath = path.join(output, 'reports');
    const files = await fs.readdir(reportsPath);
    const reports = await Promise.all(files.map(async file => JSON.parse(await fs.readFile(path.join(reportsPath, file), 'utf8'))));
    const matrix = method === 'diff' ? benchmarkDiffMatrix(id, input.proposedShards, reports) : input.matrix;
    const summary = compareBenchmark(matrix, reports, input.plans);
    await writeReport('summary.json', summary);
    console.log(JSON.stringify(summary, null, 2));
    if (process.env.GITHUB_STEP_SUMMARY) {
      const seconds = ms => (ms / 1000).toFixed(1);
      const lines = ['## MathML shard benchmark', '',
        '| Case | Arm | Jobs | Pages | Checks | Runner seconds | Parallel window (s) | Finish including planning (s) |',
        '|---|---|---:|---:|---:|---:|---:|---:|'];
      for (const [id, { full, reduced, planMs, fullStartedBeforePlanFinished }] of Object.entries(summary)) {
        for (const [arm, data] of Object.entries({ full, reduced })) {
          lines.push(`| ${id} | ${arm} | ${data.jobs} | ${data.pages} | ${data.checks} | ${seconds(data.runnerMs)} | ${seconds(data.windowMs)} | ${seconds(data.finishFromStartMs)} |`);
        }
        lines.push('', `Planner for ${id}: ${seconds(planMs)} s. Full arm overlapped planning: ${fullStartedBeforePlanFinished}.`);
      }
      await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
    }
  } else {
    throw new Error('Expected plan, run or compare');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv[2]);

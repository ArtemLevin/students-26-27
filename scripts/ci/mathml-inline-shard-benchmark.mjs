import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { audit, changedPaths } from '../../pipeline/student/publish/mathml-css-guard.mjs';
import { mathmlBrowserDiffPlan, mathmlBrowserPlan } from '../../pipeline/student/publish/mathml-browser-plan.mjs';
import { fetchLiveSnapshot, parseLiveSnapshot } from './mathml-shadow-snapshot.mjs';

export const inlineCases = {
  docs: { pr: 974, base: '862c1041186ea5498eadb04b9da838665c9d1779', head: '22dcddb50e35f3b4c496d5cfa09034c3b16eb461', chromium: 1 },
  materials: { pr: 945, base: 'd769df62bca9c68acb30b92f8db50c62455bff43', head: 'b47f252a4497b6d1e850b340f030a645849071ed', chromium: 1 },
  lesson: { pr: 946, base: 'd769df62bca9c68acb30b92f8db50c62455bff43', head: '169a822e6b2adde06b37737828b82b049fdc5c84', chromium: 6 }
};

const shardCount = 6;
const arms = ['full', 'inline'];
const output = 'mathml-inline-benchmark';
const shaPattern = /^[0-9a-f]{40}$/i;
const digest = files => createHash('sha256').update(JSON.stringify(files)).digest('hex');
const browserScript = fileURLToPath(new URL('../../pipeline/student/publish/mathml-layout.browser.mjs', import.meta.url));
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

export function needsChromium({ arm, shard, changed, expectedHead, checkoutHead }) {
  if (arm !== 'inline' || shard === 0 || !Number.isInteger(shard) || shard < 0 || shard >= shardCount ||
      !shaPattern.test(expectedHead ?? '') || checkoutHead !== expectedHead) return true;
  return mathmlBrowserDiffPlan({ changed, shardCount }).mode !== 'control-only';
}

function selectBrowser(target, { arm, shard }, snapshot) {
  const checkoutHead = git(target, 'rev-parse', '--verify', 'HEAD');
  const changed = changedPaths(target, snapshot.base, { head: checkoutHead, includeRenameSources: true });
  return { checkoutHead, runBrowser: needsChromium({ arm, shard, changed, expectedHead: snapshot.head, checkoutHead }) };
}

async function writeReport(file, data) {
  await fs.mkdir(output, { recursive: true });
  await fs.writeFile(path.join(output, file), JSON.stringify(data, null, 2) + '\n');
}

async function prepare(input, snapshot) {
  const source = process.cwd();
  if (snapshot.prHead) {
    fetchLiveSnapshot(source, snapshot);
  } else {
    git(source, 'fetch', '--depth=1', '--filter=blob:none', '--no-tags', 'origin', 'refs/pull/' + snapshot.pr + '/head');
    assert.equal(git(source, 'rev-parse', 'FETCH_HEAD'), snapshot.head, 'Benchmark PR head moved');
    git(source, 'fetch', '--depth=1', '--filter=blob:none', '--no-tags', 'origin', snapshot.base);
  }
  const target = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'mathml-inline-'));
  git(source, 'worktree', 'add', '--quiet', '--detach', '--no-checkout', target, snapshot.head);
  try {
    git(target, 'sparse-checkout', 'disable');
    git(target, 'reset', '--quiet', '--hard', 'HEAD');
    const decision = selectBrowser(target, input, snapshot);
    await writeReport('preflight.json', { input, target, ...decision });
    if (process.env.GITHUB_OUTPUT) {
      await fs.appendFile(process.env.GITHUB_OUTPUT, 'run_browser=' + decision.runBrowser + '\n');
    }
    console.log(JSON.stringify({ ...input, ...decision, base: snapshot.base, pr: snapshot.pr, prHead: snapshot.prHead }));
  } catch (error) {
    git(source, 'worktree', 'remove', '--force', target);
    throw error;
  }
}

async function run(input, snapshot) {
  const { target, ...prepared } = JSON.parse(await fs.readFile(path.join(output, 'preflight.json'), 'utf8'));
  assert.ok(path.dirname(target) === await fs.realpath(os.tmpdir()) &&
    /^mathml-inline-[a-zA-Z0-9]{6}$/.test(path.basename(target)) && await fs.realpath(target) === target,
  'Expected the isolated benchmark checkout');
  try {
    assert.deepEqual(prepared.input, input, 'Benchmark job differs from preflight');
    const decision = selectBrowser(target, input, snapshot);
    assert.deepEqual(decision, { checkoutHead: prepared.checkoutHead, runBrowser: prepared.runBrowser },
      'Checkout or browser decision changed after preflight');
    assert.equal(decision.checkoutHead, snapshot.head, 'Browser checkout moved from the pinned revision');
    let files = [], checks = 0;
    if (decision.runBrowser) {
      const changed = changedPaths(target, snapshot.base);
      const fullPlan = mathmlBrowserPlan({ root: target, changed, mathPages: audit(target).mathPages, shardCount });
      files = fullPlan.shards[input.shard];
      execFileSync(process.execPath, [browserScript], {
        cwd: target, stdio: 'inherit',
        env: { ...process.env, MATHML_BASE_SHA: snapshot.base, MATHML_SHARD: String(input.shard),
          MATHML_SHARDS: String(shardCount) }
      });
      const report = JSON.parse(await fs.readFile(path.join(target, 'mathml-audit', 'browser-' + input.shard + '.json'), 'utf8'));
      assert.equal(report.files, files.length);
      assert.equal(report.checks, files.length * 4);
      assert.deepEqual(report.blocking, []);
      checks = report.checks;
    }
    await writeReport('report.json', { ...input, ...decision, base: snapshot.base, pr: snapshot.pr, prHead: snapshot.prHead,
      pages: files.length, digest: digest(files), checks, finished: Date.now() });
  } finally {
    git(process.cwd(), 'worktree', 'remove', '--force', target);
  }
}

export function compareInlineReports(reports, cases = inlineCases) {
  const expected = Object.keys(cases).length * shardCount * arms.length;
  assert.equal(reports.length, expected, 'Missing or unexpected shard reports');
  const find = (id, arm, shard) => {
    const matches = reports.filter(row => row.id === id && row.arm === arm && row.shard === shard);
    assert.equal(matches.length, 1, 'Expected one report for ' + [id, arm, shard].join('/'));
    const [report] = matches;
    assert.equal(report.checkoutHead, cases[id].head, 'Unexpected checkout');
    assert.equal(report.base, cases[id].base, 'Unexpected comparison base');
    if (cases[id].prHead) {
      assert.equal(report.pr, cases[id].pr, 'Unexpected pull request');
      assert.equal(report.prHead, cases[id].prHead, 'Unexpected PR head');
    }
    assert.ok(Number.isSafeInteger(report.pages) && report.pages >= 0);
    assert.equal(report.checks, report.pages * 4, 'Incomplete page checks');
    assert.match(report.digest, /^[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(report.started) && Number.isSafeInteger(report.finished) &&
      report.finished >= report.started, 'Invalid runner timing');
    return report;
  };

  return Object.fromEntries(Object.entries(cases).map(([id, snapshot]) => {
    const full = [], inline = [];
    for (let shard = 0; shard < shardCount; shard++) {
      const original = find(id, 'full', shard);
      const candidate = find(id, 'inline', shard);
      assert.equal(original.runBrowser, true, 'Full arm is missing a browser run');
      assert.equal(candidate.runBrowser, snapshot.chromium === shardCount || shard === 0,
        'Unexpected inline browser decision');
      assert.equal(candidate.digest, original.digest, 'Page selection differs');
      assert.equal(candidate.pages, original.pages);
      if (!candidate.runBrowser) assert.equal(candidate.pages, 0, 'Skipped shard contains pages');
      full.push(original);
      inline.push(candidate);
    }
    const commonStart = Math.min(...[...full, ...inline].map(row => row.started));
    const stats = rows => ({
      jobs: rows.length, chromiumJobs: rows.filter(row => row.runBrowser).length,
      pages: rows.reduce((sum, row) => sum + row.pages, 0), checks: rows.reduce((sum, row) => sum + row.checks, 0),
      runnerMs: rows.reduce((sum, row) => sum + row.finished - row.started, 0),
      finishFromStartMs: Math.max(...rows.map(row => row.finished)) - commonStart
    });
    return [id, { full: stats(full), inline: stats(inline) }];
  }));
}

async function main(mode) {
  const live = process.env.MATHML_SHADOW_PR ? parseLiveSnapshot(process.env) : null;
  const cases = live ? { ['pr-' + live.pr]: live } : inlineCases;
  if (mode === 'compare') {
    const root = path.join(output, 'reports');
    const folders = await fs.readdir(root);
    const reports = await Promise.all(folders.map(async name =>
      JSON.parse(await fs.readFile(path.join(root, name, 'report.json'), 'utf8'))));
    const summary = compareInlineReports(reports, cases);
    const record = live ? { snapshot: live, comparison: summary } : summary;
    await writeReport('summary.json', record);
    console.log(JSON.stringify(record, null, 2));
    if (process.env.GITHUB_STEP_SUMMARY) {
      const seconds = ms => (ms / 1000).toFixed(1);
      const lines = ['## MathML inline shard benchmark', '',
        ...(live ? [`PR #${live.pr} | base: \`${live.base}\` | head: \`${live.prHead}\` | merge: \`${live.head}\``, ''] : []),
        '| Case | Arm | Jobs | Chromium runs | Pages | Checks | Runner seconds | Seconds to result |',
        '|---|---|---:|---:|---:|---:|---:|---:|'];
      for (const [id, strategies] of Object.entries(summary)) for (const [arm, data] of Object.entries(strategies)) {
        lines.push(`| ${id} | ${arm} | ${data.jobs} | ${data.chromiumJobs} | ${data.pages} | ${data.checks} | ${seconds(data.runnerMs)} | ${seconds(data.finishFromStartMs)} |`);
      }
      await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
    }
    return;
  }
  const id = live ? 'pr-' + live.pr : process.env.BENCHMARK_CASE;
  const arm = process.env.BENCHMARK_ARM;
  const shard = Number(process.env.MATHML_SHARD);
  const started = Number(process.env.BENCHMARK_STARTED_MS);
  assert.ok(Object.hasOwn(cases, id) && arms.includes(arm) && Number.isInteger(shard) &&
    shard >= 0 && shard < shardCount && Number.isSafeInteger(started), 'Invalid benchmark job');
  const input = { id, arm, shard, started };
  if (mode === 'prepare') await prepare(input, cases[id]);
  else if (mode === 'run') await run(input, cases[id]);
  else throw new Error('Expected prepare, run or compare');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv[2]);

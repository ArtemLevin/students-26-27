import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { classifyImpact, gitImpact, parseNameStatus } from './impact-classifier.mjs';

const baseSha = 'a'.repeat(40);
const headSha = 'b'.repeat(40);
const roster = new Map([['alpha', 'v2'], ['beta', 'v2'], ['legacy', 'legacy']]);
const manifest = (paths, options = {}) => classifyImpact({
  event: 'pull_request', baseSha, headSha, comparisonBaseSha: baseSha, roster,
  changes: paths.map(file => ({ status: 'M', paths: [file] })), ...options
});

test('cabinet impact includes HTML, canonical metadata, local runtime, chemistry and materials', () => {
  const result = manifest([
    'students/alpha/site/08.12.26.html',
    'students/alpha/site/data/lessons/2026-12-08.lesson.json',
    'students/alpha/pdf_docs/08.12.26.pdf',
    'students/alpha/chemistry/site/17-07-26.html',
    'students/beta/site/styles.css'
  ]);
  assert.equal(result.mode, 'shadow');
  assert.equal(result.scope, 'cabinets');
  assert.deepEqual(result.students, [{ id: 'alpha', kind: 'v2' }, { id: 'beta', kind: 'v2' }]);
  assert.deepEqual(result.lessons, [{ student: 'alpha', date: '2026-07-17' }, { student: 'alpha', date: '2026-12-08' }]);
  assert.deepEqual(result.modules, ['chemistry', 'materials', 'student-data', 'student-site']);
  assert.ok(result.requiredChecks.includes('lesson-browser'));
  assert.ok(result.requiredChecks.includes('heatmap'));
  assert.deepEqual(result.skipReasons, {});
});

test('empty scope and allowlisted pipeline notes keep unconditional and specialized coverage', () => {
  for (const files of [[], ['docs/PUBLICATION_PIPELINE_V3.md', 'docs/CI_ARTIFACT_INVENTORY.md']]) {
    const result = manifest(files, { legacyDashboard: { heavy: false, migrationRecovery: false } });
    assert.equal(result.scope, 'pipeline-notes');
    assert.deepEqual(result.requiredChecks, ['mathml-static', 'mathml-browser', 'specialized']);
    assert.ok(result.skipReasons.dashboard);
    assert.equal(result.comparison.dashboardRecommendationDiffers, false);
  }
  assert.equal(manifest(['docs/heatmap-recovery/example.md']).scope, 'full');
});

test('legacy mismatch is reported and unknown or shared inputs propose the full suite', () => {
  const files = [
    ['shared/practice/theme.css', 'shared-runtime'],
    ['pipeline/schemas/student.schema.json', 'contracts'],
    ['pipeline/student/publish/plan.mjs', 'pipeline'],
    ['pipeline/migration/coverage.mjs', 'migration'],
    ['.github/workflows/test.yml', 'ci'],
    ['students/missing/site/index.html', 'unknown-cabinet'],
    ['students/legacy/site/index.html', 'legacy-cabinet'],
    ['students/alpha/student-contract.json', 'student-contract'],
    ['other/new-folder/file.txt', 'unknown']
  ];
  for (const [file, reason] of files) {
    const result = manifest([file], { legacyDashboard: { heavy: false, migrationRecovery: false } });
    assert.equal(result.scope, 'full');
    assert.ok(result.fallbackReasons.includes(reason));
    assert.deepEqual(result.skipReasons, {});
    assert.equal(result.comparison.dashboardRecommendationDiffers, true);
  }
});

test('Git rename, copy, deletion and unusual filenames preserve every changed path', () => {
  const renamed = 'students/alpha/pdf_docs/08.12.26.pdf';
  const destination = 'students/beta/pdf_docs/09.12.26.pdf';
  const named = 'students/beta/site/a\tb\nc.html';
  const deleted = 'students/alpha/site/2026-02-29.html';
  const changes = parseNameStatus(`R100\0${renamed}\0${destination}\0C090\0${destination}\0${named}\0D\0${deleted}\0`);
  assert.deepEqual(changes, [
    { status: 'R100', paths: [renamed, destination] },
    { status: 'C090', paths: [destination, named] },
    { status: 'D', paths: [deleted] }
  ]);
  const result = manifest([], { changes });
  assert.deepEqual(result.paths, [renamed, destination, named, deleted].sort());
  assert.deepEqual(result.lessons, [{ student: 'alpha', date: '2026-12-08' }, { student: 'beta', date: '2026-12-09' }]);
  assert.throws(() => parseNameStatus('R100\0one\0'), /Incomplete/);
  assert.throws(() => parseNameStatus('M\0unterminated'), /Unterminated/);
});

test('real Git history uses PR merge-base and push before SHA, preserving removed legacy cabinets', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'publication-impact-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const write = (target, text) => {
    fs.mkdirSync(path.dirname(path.join(root, target)), { recursive: true });
    fs.writeFileSync(path.join(root, target), text);
  };
  const commit = message => {
    git('add', '-A');
    git('commit', '-qm', message);
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Impact Fixture');
  git('config', 'user.email', 'impact@example.invalid');
  write('students/alpha/student-contract.json', '{}\n');
  write('students/legacy/site/index.html', '<p>Legacy</p>\n');
  const fork = commit('common base');
  git('switch', '-qc', 'feature');
  write('students/alpha/site/08.12.26.html', '<p>New lesson</p>\n');
  fs.rmSync(path.join(root, 'students/legacy'), { recursive: true });
  const headSha = commit('lesson and deletion');
  git('switch', '-q', 'main');
  write('shared/practice/theme.css', '.example {}\n');
  const baseSha = commit('base branch only');
  const pr = gitImpact({ root, event: 'pull_request', baseSha, headSha });
  const push = gitImpact({ root, event: 'push', baseSha, headSha });
  assert.equal(pr.comparisonBaseSha, fork);
  assert.equal(push.comparisonBaseSha, baseSha);
  assert.deepEqual(pr.students, [{ id: 'alpha', kind: 'v2' }, { id: 'legacy', kind: 'legacy' }]);
  assert.ok(pr.fallbackReasons.includes('legacy-cabinet'));
  assert.ok(!pr.paths.includes('shared/practice/theme.css'));
  assert.ok(push.paths.includes('shared/practice/theme.css'));
  for (const before of [null, '0'.repeat(40), 'f'.repeat(40), '--help']) {
    assert.equal(gitImpact({ root, event: 'push', baseSha: before, headSha }).scope, 'full');
  }
});

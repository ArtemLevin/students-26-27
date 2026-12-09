import assert from 'node:assert/strict';
import test from 'node:test';
import { candidateBrowserTarget } from './publication-candidate-browser-qa.mjs';

const base = '1'.repeat(40);
const head = '2'.repeat(40);
const intent = 'pipeline/publication-intents/student_one/2026-12-08.json';
const candidate = {
  branch: 'publication/student_one/2026-12-08-123456abcdef-111111111111',
  base, head, revision: head + ' ' + base, intents: [intent]
};

test('selects the cabinet and date from the matching reviewed candidate', () => {
  assert.deepEqual(candidateBrowserTarget(candidate), { studentId: 'student_one', date: '2026-12-08' });
});

test('rejects stale bases, a merge checkout and an invalid branch shape', () => {
  assert.throws(() => candidateBrowserTarget({ ...candidate, base: '3'.repeat(40) }), /exact PR base/);
  assert.throws(() => candidateBrowserTarget({ ...candidate, revision: candidate.revision + ' ' + head }), /only parent/);
  assert.throws(() => candidateBrowserTarget({ ...candidate, branch: 'lesson/student_one' }), /publication branch/);
});

test('rejects missing, additional and out-of-scope reviewed intents', () => {
  const other = 'pipeline/publication-intents/student_one/2026-12-07.json';
  for (const intents of [[], [other], [intent, other]]) {
    assert.throws(() => candidateBrowserTarget({ ...candidate, intents }), /own reviewed publication intent/);
  }
});

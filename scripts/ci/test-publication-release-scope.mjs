import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { qualifyReleaseScope } from './publication-release-scope.mjs';

const baseSha = 'a'.repeat(40);
const headSha = 'b'.repeat(40);
const inputHash = 'c'.repeat(64);
const intentSource = '{"studentId":"example","lessonDate":"2026-12-03"}\n';
const intentHash = createHash('sha256').update(intentSource).digest('hex');
const contract = { version: 2, studentId: 'example', planning: { state: 'site/data/ktp-state.json' },
  lessons: { registry: 'site/lesson-registry.js', metadataDir: 'site/data/lessons' },
  competencies: { mastery: 'site/data/mastery-state.json' }, practice: { config: 'site/practice-config.js' } };
const changedFiles = ['students/example/site/03.12.26.html', 'students/example/site/data/lessons/2026-12-03.lesson.json',
  'students/example/site/index.html', 'pipeline/publication-intents/example/2026-12-03.json'];
const candidate = {
  branch: 'publication/example/2026-12-03-cccccccccccc-aaaaaaaaaaaa',
  actor: 'Publisher[bot]', allowedActor: 'publisher[bot]',
  baseSha, headSha, parents: baseSha, message: `Publish lesson\n\nPublication input SHA-256: ${inputHash}\n`,
  body: [`- Reviewed base: \`${baseSha}\``, `- Candidate HEAD: \`${headSha}\``,
    `- Intent SHA-256: \`${intentHash}\``, `- Input SHA-256: \`${inputHash}\``].join('\n'),
  intentSource, contract, changedFiles, fileModes: new Map(changedFiles.map(file => [file, '100644']))
};

test('a pinned single-lesson PR by the configured actor qualifies for consideration', () => {
  assert.deepEqual(qualifyReleaseScope(candidate), {
    eligible: true, reason: 'validated-release-shape', studentId: 'example', date: '2026-12-03'
  });
});

test('rejects unconfigured or wrong authors and manual branches', () => {
  assert.equal(qualifyReleaseScope({ ...candidate, allowedActor: '' }).reason, 'release-actor-unconfigured');
  assert.equal(qualifyReleaseScope({ ...candidate, actor: 'another' }).reason, 'release-actor-mismatch');
  assert.equal(qualifyReleaseScope({ ...candidate, branch: 'infra/change' }).reason, 'branch-is-not-a-prepared-release');
});

test('rejects wrong parents, malformed candidate date, intent and input metadata', () => {
  for (const payload of [
    { ...candidate, parents: `${baseSha} ${headSha}` },
    { ...candidate, branch: candidate.branch.replace('12-03', '02-31') },
    { ...candidate, intentSource: intentSource.replace('example', 'another') },
    { ...candidate, message: 'unverified' }, { ...candidate, body: '' }
  ]) assert.equal(qualifyReleaseScope(payload).eligible, false);
});

test('rejects another lesson or cabinet, workflow files, contract updates and non-regular objects', () => {
  for (const file of ['students/example/site/04.12.26.html', 'students/another/site/03.12.26.html',
    '.github/workflows/ci.yml', 'students/example/student-contract.json', 'students/example/site/03.12.26.html//extra',
    'students/example/site/03.12.26.html\n',
    'students/example/site/data/lessons/2026-12-04.lesson.json']) {
    assert.equal(qualifyReleaseScope({ ...candidate, changedFiles: [...changedFiles, file],
      fileModes: new Map([...candidate.fileModes, [file, '100644']]) }).eligible, false);
  }
  for (const mode of [undefined, '120000', '100755']) {
    assert.equal(qualifyReleaseScope({ ...candidate,
      fileModes: new Map([...candidate.fileModes, [changedFiles[0], mode]]) }).eligible, false);
  }
});

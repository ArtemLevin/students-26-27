import assert from 'node:assert/strict';
import test from 'node:test';
import { gitCabinetScope, parseCabinetFiles, selectCabinet } from './lesson-cabinet-scope.mjs';

const student = 'sample_student';
const date = '2026-12-10';
const cabinet = `students/${student}/`;
const metadata = cabinet + `site/data/lessons/${date}.lesson.json`;
const intent = `pipeline/publication-intents/${student}/${date}.json`;
const scenarios = `scripts/ci/lesson-browser-scenarios/${student}/${date}.json`;
const contract = {
  version: 2, studentId: student, studentName: 'Sample Student', program: 'Math',
  planning: { mode: 'rolling', plan: 'site/data/ktp-plan.json', state: 'site/data/ktp-state.json' },
  lessons: { registry: 'site/lesson-registry.js', metadataDir: 'site/data/lessons' },
  competencies: { catalog: 'site/data/competency-catalog.json', mastery: 'site/data/mastery-state.json' },
  practice: { config: null }
};
const records = {
  [cabinet + 'student-contract.json']: contract,
  [metadata]: { studentId: student, date, materials: { html: '10.12.26.html', lab: '10.12.26-lab.html' } },
  [intent]: { studentId: student, lessonDate: date },
  [scenarios]: { lab: { cases: ['a case'] } }
};
const files = [
  metadata, intent, scenarios, cabinet + 'site/dashboard.js', cabinet + 'site/index.html',
  cabinet + 'site/10.12.26.html', cabinet + 'site/10.12.26-lab.html', cabinet + 'pdf_docs/10.12.26.pdf'
];

test('recognizes the cabinet and date with canonical publication sidecars', () => {
  const selected = selectCabinet({ files, read: f => records[f] });
  assert.deepEqual(selected, { student, date, reason: 'single-canonical-lesson' });
});

test('retains full coverage for shared paths, other students, dates and missing scenarios', () => {
  for (const file of ['shared/student-dashboard/main.js', '.github/workflows/a.yml',
    'students/elsewhere/site/index.html', cabinet+'site/11.12.26.html', cabinet+'student-contract.json',
    'scripts/ci/test-lesson-browser-qa.mjs', 'pipeline/publication-intents/elsewhere/2026-12-10.json']) {
    assert.equal(selectCabinet({ files: [...files,file], read: f => records[f] }).student, '', file);
  }
  assert.equal(selectCabinet({ files, read: f => f===scenarios?{}:records[f] }).student, '');
  assert.equal(gitCabinetScope({event:'workflow_dispatch'}).student,'');
});

test('accepts ordinary additions and rejects unproven file types and rename sources', () => {
  const good = '1'.repeat(40);
  const missing = '0'.repeat(40);
  const add = `:000000 100644 ${missing} ${good} A\0${files[0]}\0`;
  assert.deepEqual(parseCabinetFiles(add),[metadata]);
  for (const change of [add.replace('100644','120000'), add.replace(' A\0',' D\0'),
    add.replace(' A\0',' R100\0'), add.replace('100644','100755'), add.slice(0,-1)]) {
    assert.throws(() => parseCabinetFiles(change));
  }
});

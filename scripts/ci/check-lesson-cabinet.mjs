import { checkPdfLesson } from './pdf-lesson.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadJson, validateStudentPackage } from '../../pipeline/student/contract.mjs';
import { loadPracticeStudentContracts } from '../../shared/practice/validate-configs.mjs';

const student = process.env.CABINET_STUDENT;
if (!/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(student ?? '')) throw new Error('Expected exactly one cabinet');
const root = process.cwd();
const cabinet = `students/${student}`;
const pdf = process.env.CABINET_PDF === 'true';
if(process.env.CABINET_REVIEW==='true'){
  const {reviewPlan,reviewStem}=await import('../../services/teacher/review.mjs');
  const {context}=await import('../../services/teacher/lesson-stage.mjs');
  const {date,attempt}=loadJson(cabinet+'/site/data/homework-reviews.json').reviews.at(-1);
  const stem=cabinet+'/review_docs/'+reviewStem(date,attempt);
  const tex=fs.readFileSync(stem+'.tex'),bytes=fs.readFileSync(stem+'.pdf');
  if(date!==process.env.CABINET_DATE||bytes.slice(0,5).toString()!=='%PDF-'||bytes.length>50000000)
    throw Error('Invalid review date or PDF');
  const {summary}=reviewPlan({root,ctx:context(root,student),tex,pdf:bytes,date});
  if(!summary.repeated||summary.attempt!==attempt)throw Error('Incorrect review link');
  console.log('Verified review PDF, HAOS assignment and lesson link');
}else if (pdf) {
  checkPdfLesson({student, date: process.env.CABINET_DATE, read: file => fs.readFileSync(file)});
  console.log('Checked PDF, lesson links, date and archive entry');
}
validateStudentPackage({ root, studentId: student });
const contract = loadJson(path.join(root, cabinet, 'student-contract.json'));
const node = (...args) => execFileSync(process.execPath, args, { stdio: 'inherit' });
node('design-system/test-contract.mjs', student);
node('shared/student-dashboard/test-index-inventory.mjs', student);
if (contract.practice.config !== null) {
  await loadPracticeStudentContracts(student, { root });
  node('shared/practice/audit-lesson-coverage.mjs', '--student', student);
}
const testDir = path.join(cabinet, 'site/tests');
if (fs.existsSync(testDir)) {
  const tests = fs.readdirSync(testDir).filter(name => name.endsWith('.test.mjs') &&
    (!pdf || /^(heatmap-|ktp-|student-platform-v2\.)/.test(name) && !/browser/i.test(name))).sort();
  if (tests.length) node('--test', ...tests.map(name => path.join(testDir, name)));
  const legacyRunner = path.join(testDir, 'dashboard-regression.mjs');
  if (!pdf && fs.existsSync(legacyRunner)) node(legacyRunner);
}
console.log('Cabinet checked: ' + student);

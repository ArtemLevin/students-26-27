import { pdfScope, onlyDocuments } from './pdf-lesson.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isCalendarDate, validateStudentContractData } from '../../pipeline/student/contract.mjs';
import { allowedContractPaths, allowedReleaseAsset } from './publication-release-scope.mjs';

const sha = /^(?!0{40}$)[a-f0-9]{40}$/;
const metadataPath = /^students\/([a-z0-9]+(?:_[a-z0-9]+)*)\/site\/data\/lessons\/(\d{4}-\d{2}-\d{2})\.lesson\.json$/;
const git = (root, ...args) => execFileSync('git', args, {
  cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 8 * 1024 * 1024
});
const full = reason => ({ student: '', date: '', reason });

export function parseCabinetFiles(raw) {
  if (!raw) return [];
  if (!raw.endsWith('\0')) throw new Error('Unterminated Git diff');
  const entries = raw.slice(0, -1).split('\0');
  const paths = [];
  for (let i = 0; i < entries.length; i += 2) {
    const [mode, newMode, before, after, status] = entries[i].slice(1).split(' ');
    const file = entries[i + 1];
    if (!entries[i].startsWith(':') || !file || file.includes('\uFFFD') ||
        !/^[AM]$/.test(status) || newMode !== '100644' ||
        mode !== (status === 'A' ? '000000' : '100644') ||
        !(status === 'A' ? /^0{40}$/.test(before) : sha.test(before)) ||
        !sha.test(after)) throw new Error('Unexpected Git change');
    paths.push(file);
  }
  return paths;
}

export function selectCabinet({ files, read }) {
  const lessons = files.map(file => file.match(metadataPath)).filter(Boolean);
  if (lessons.length !== 1) return full('expected-one-lesson-record');
  const [record, student, date] = lessons[0];
  if (!isCalendarDate(date)) return full('invalid-lesson-date');
  const prefix = `students/${student}/`;
  const intentPath = `pipeline/publication-intents/${student}/${date}.json`;
  const scenariosPath = `scripts/ci/lesson-browser-scenarios/${student}/${date}.json`;
  const contractFile = prefix + 'student-contract.json';
  const contract = validateStudentContractData(read(contractFile, 'base'), { studentId: student });
  if (prefix + contract.lessons.metadataDir + '/' + date + '.lesson.json' !== record) return full('unexpected-metadata-path');
  const allowed = allowedContractPaths(contract, date);
  if (files.some(file => file !== intentPath && file !== scenariosPath &&
      (!file.startsWith(prefix) || !(allowed.has(file.slice(prefix.length)) ||
        allowedReleaseAsset(file.slice(prefix.length), date))))) return full('change-outside-lesson');
  const lesson = read(record);
  const intent = read(intentPath);
  if (lesson.studentId !== student || lesson.date !== date || intent.studentId !== student ||
      intent.lessonDate !== date || typeof lesson.materials?.html !== 'string') return full('missing-lesson-identity');
  // The generic lesson browser QA requires an explicit scenario for every
  // companion HTML. Legacy publications still retain their full workflows.
  const companions = Object.entries(lesson.materials).filter(([name, value]) => name !== 'html' &&
    typeof value === 'string' && /\.html(?:[?#]|$)/i.test(value));
  if (companions.length) {
    const scenarios = read(scenariosPath);
    if (companions.some(([name]) => !scenarios[name]?.cases?.length)) return full('missing-companion-scenario');
  }
  return { student, date, reason: 'single-canonical-lesson' };
}

// A review is an append-only index row plus two new files for the exact lesson.
export function reviewScope(files,read,existed){
  if(files.length!==3)return null;
  const index=files.find(p=>/^students\/[a-z0-9]+(?:_[a-z0-9]+)*\/site\/data\/homework-reviews\.json$/.test(p));
  if(!index)return null;
  const student=index.split('/')[1];
  const before=existed(index)?JSON.parse(read(index,'base')):{version:1,studentId:student,reviews:[]};
  const after=JSON.parse(read(index));
  const {date,attempt}=after.reviews.at(-1);
  if(before.version!==1||before.studentId!==student||!isCalendarDate(date)||!date.startsWith('20')||
     !Number.isInteger(attempt)||attempt<1||attempt>999||
     before.reviews.some(row=>row.date===date&&row.attempt===attempt))return null;
  before.reviews.push({date,attempt});
  if(JSON.stringify(before)!==JSON.stringify(after))return null;
  const stem=date.slice(2).split('-').reverse().join('.')+'-review'+(attempt===1?'':'-attempt-'+attempt);
  for(const ext of ['tex','pdf']){
    const file='students/'+student+'/review_docs/'+stem+'.'+ext;
    if(!files.includes(file)||existed(file))return null;
  }
  return {student,date,reason:'homework-review',pdf:true,review:true};
}

export function gitCabinetScope({ root = process.cwd(), event, base, expectedCheckout, prHead }) {
  if (!['pull_request', 'push'].includes(event) || !sha.test(base ?? '') || !sha.test(expectedCheckout ?? '')) {
    return full('invalid-comparison');
  }
  try {
    const checkout = git(root, 'rev-parse', 'HEAD').trim();
    if (checkout !== expectedCheckout) return full('wrong-checkout');
    if (event === 'pull_request') {
      if (!sha.test(prHead ?? '') || git(root, 'show', '-s', '--format=%P', checkout).trim() !== `${base} ${prHead}`) {
        return full('wrong-merge-parents');
      }
    } else {
      git(root, 'merge-base', '--is-ancestor', base, checkout);
    }
    const files = parseCabinetFiles(git(root, 'diff', '--raw', '--no-abbrev', '-z', '--no-renames', base, checkout, '--'));
    if (onlyDocuments(files)) return {...full('documents-only'), documents:true};
    const read = (file, tree) => git(root, 'show', `${tree === 'base' ? base : checkout}:${file}`);
    const existed=file=>Boolean(git(root,'ls-tree',base,'--',file));
    const pdf = reviewScope(files,read,existed) ?? pdfScope(files, read, existed);
    return pdf ?? selectCabinet({ files, read: (file, tree) => JSON.parse(read(file, tree)) });
  } catch {
    return full('unable-to-prove-scope');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const plan = gitCabinetScope({ event: process.env.GITHUB_EVENT_NAME, base: process.env.CABINET_BASE_SHA,
    expectedCheckout: process.env.GITHUB_SHA, prHead: process.env.CABINET_PR_HEAD });
  console.log(JSON.stringify(plan));
  if (process.env.GITHUB_OUTPUT) {
    const mode = plan.student ? 'cabinet' : 'full';
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `mode=${mode}\nstudent=${plan.student}\ndate=${plan.date}\nreview=${plan.review === true}\npdf=${plan.pdf === true}\ndocuments=${plan.documents === true}\n`);
  }
}

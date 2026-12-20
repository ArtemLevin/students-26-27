// Pilot-only, read-only preview. No Git, writes, TeX compilation or publication.
import {readFileSync, statSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {loadJson, resolveStudentContractPath, validateStudentContractData, validateKtpPlanData} from '../pipeline/student/contract.mjs';
import {loadCompetencyCatalog} from '../pipeline/student/publication-contract.mjs';
import {previewLesson} from '../services/teacher/lesson-input.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const pilot = {studentId:'filipp_luzianin',subject:'physics'};

export function previewFile(args) {
  const {values,positionals} = parseArgs({args,allowPositionals:true,options:{
    date:{type:'string'}, title:{type:'string'}, skills:{type:'string'}
  }});
  const [studentId,file] = positionals;
  if (positionals.length !== 2 || studentId !== pilot.studentId || !/\.tex$/i.test(file)) {
    throw Error('Ожидается filipp_luzianin и путь к файлу .tex');
  }
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > 25000000) throw Error('Проверьте размер TeX');
  const local = path => resolveStudentContractPath(root,studentId,path);
  const contract = validateStudentContractData(loadJson(local('student-contract.json')),{studentId});
  const catalog = loadCompetencyCatalog(local(contract.competencies.catalog));
  const plan = validateKtpPlanData(loadJson(local(contract.planning.plan)),{studentId});
  const form = {};
  if (values.date !== undefined) form.lessonDate = values.date;
  if (values.title !== undefined) form.title = values.title;
  if (values.skills !== undefined) form.skills = loadJson(values.skills);
  const draft = previewLesson(readFileSync(file),{...pilot,catalog,plan},form);
  const names = new Map(catalog.data.groups.flatMap(group => group.items.map(s => [s.id,s.title])));
  return {...draft, skills:draft.skills.map(s => ({...s,title:names.get(s.competencyId)})),
    missing:['title','lessonDate'].filter(k => !draft[k]), requiresConfirmation:true};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    console.log(JSON.stringify(previewFile(process.argv.slice(2)),null,2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

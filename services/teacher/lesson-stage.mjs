import {applyDraft} from './curriculum.mjs';
import {updateMigrationBaseline,updateRoster as updateDesignRoster} from '../../scripts/create-student.mjs';
import {profile,seed,cabinetRoot,privateRoot,renderHome} from './roster.mjs';
// Build and verify an unpublished file set from one local Git revision.
// Neither the caller's index nor its working directory participates in writes.
import {reviewPlan} from './review.mjs';
import {parseLessonRegistrySource} from '../../pipeline/student/publication-contract.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {loadJson, validateStudentContractData, validateKtpPlanData, resolveStudentContractPath} from '../../pipeline/student/contract.mjs';
import {loadCompetencyCatalog, loadLessonRegistry} from '../../pipeline/student/publication-contract.mjs';
import {normalizeLessonDate} from '../../pipeline/student/publish/artifact.mjs';
import {buildV2PublicationPlan} from '../../pipeline/student/publish/plan.mjs';
import {executeV2Publication} from '../../pipeline/student/publish/transaction.mjs';
import {projectPilotIndex} from '../../pipeline/student/publish/pilot-index.mjs';
import {checkPdfLesson, pdfScope} from '../../scripts/ci/pdf-lesson.mjs';
import {prepareLesson} from './lesson-input.mjs';

// Only the subject cabinets linked from the teacher roster may be staged.
const cabinets=new Set([
  "nastya_pavlova",
  "anna_bannova",
  "anna_trapeznikova",
  "volodia_khachaturian",
  "volodia_khachaturian_math",
  "daniil_khriastov",
  "denis_ermolaev",
  "ekaterina",
  "ekaterina_gnedkova",
  "kirill_zinoviev",
  "kiril_zinoviev_physics",
  "xenia_vasilchenko",
  "xenia_klykova",
  "mark_gukin",
  "matvey_gorbachev",
  "nadya_klimenko",
  "nikol_sarkisyants",
  "sofya_kalney",
  "sofya_luzianina",
  "sofya_khomenko",
  "timofey",
  "filipp_luzianin",
  "jaroslav_vereschagin",
  "jaroslav_gavrilov",
  "agnia"
]);
const physics=new Set(['filipp_luzianin','kiril_zinoviev_physics','volodia_khachaturian','sofya_luzianina']);
export const available=(id,root=process.cwd())=>cabinets.has(id)||!!profile(cabinetRoot(root,id),id);
const mapCheck = fileURLToPath(new URL('../../scripts/ci/pdf-map-check.mjs',import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const env = Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_|TOKEN/i.test(k)));
function git(cwd,...args) {
  return execFileSync('git',['-c','core.autocrlf=false',...args],{
    cwd,env,encoding:'utf8',timeout:60000,maxBuffer:16000000,stdio:['ignore','pipe','pipe']
  }).trim();
}

function checkPdf(pdf) {
  if (!(pdf instanceof Uint8Array) || pdf.length > 50000000 ||
      Buffer.from(pdf.subarray(0,5)).toString() !== '%PDF-') throw Error('Проверьте PDF и его размер');
  let info;
  try {
    info = execFileSync('pdfinfo',['-'],{input:pdf,encoding:'utf8',timeout:15000,
      env:{...env,LC_ALL:'C'},stdio:['pipe','pipe','pipe']});
  } catch (e) {
    if (e.code === 'ENOENT') throw Error('Для проверки PDF установите pdfinfo (Poppler)');
    throw Error('Не удалось прочитать PDF');
  }
  if (!/^Pages:\s+[1-9]\d*\s*$/m.test(info) || !/^Encrypted:\s+no\s*$/m.test(info)) {
    throw Error('Требуется PDF с доступными страницами без шифрования');
  }
}

// A shared clone of a shallow checkout can repack the entire repository.
// Use a private index and work tree, reading only this student's pinned tree.
function checkout(repository, root, base, dir) {
  const files = git(repository,'ls-tree','-r','-z',base,'--',dir).split('\0').filter(Boolean);
  if (!files.length || files.some(row=>!/^100(644|755) blob /.test(row))) {
    throw Error('Кабинет отсутствует или содержит ссылки');
  }
  fs.mkdirSync(root);
  execFileSync('git',['-c','core.autocrlf=false','--work-tree='+root,
    'restore','--source='+base,'--worktree','--',dir],{
    cwd:repository,timeout:60000,stdio:'pipe',
    env:{...env,GIT_INDEX_FILE:path.join(path.dirname(root),'private-index')}
  });
}

export function context(root,studentId) {
  const managed=profile(root,studentId);
  if(!managed&&!cabinets.has(studentId))throw Error('Неизвестный кабинет');
  const local = file=>resolveStudentContractPath(root,studentId,file);
  const contract = validateStudentContractData(loadJson(local('student-contract.json')),{studentId});
  const catalog = loadCompetencyCatalog(local(contract.competencies.catalog));
  const plan = validateKtpPlanData(loadJson(local(contract.planning.plan)),{studentId});
  return {studentId,subject:managed?.subject??(physics.has(studentId)?'physics':'math'),catalog,plan,practice:!!contract.practice.config};
}

export function reviewLessons(repo,student,ref='HEAD'){
  if(!available(student,repo)||!['HEAD','origin/main'].includes(ref))throw Error('Неизвестный кабинет');
  if(!git(repo,'ls-tree',ref,'--','students/'+student))return [];
  return Array.from(parseLessonRegistrySource(git(repo,'show',ref+':students/'+student+'/site/lesson-registry.js')))
    .map(({date,title})=>({date,title})).sort((a,b)=>b.date.localeCompare(a.date));
}

// baseRef is server configuration (HEAD for the local CLI, origin/main after fetch).
export function stageLesson({repository,baseRef='HEAD',kind='lesson',student,tex,pdf,form={},confirmation,expectedId}) {
  if (!available(student,repository)) throw Error('Неизвестный кабинет');
  const studentId=student,dir='students/'+studentId+'/',site=dir+'site/';
  if (!['HEAD','origin/main'].includes(baseRef)) throw Error('Недопустимая база');
  const repo = fs.realpathSync(repository);
  const revision = ()=>git(repo,'rev-parse','--verify',baseRef+'^{commit}');
  const baseSha = revision();
  checkPdf(pdf);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'teacher-stage-'));
  const root = path.join(temp,'work');
  try {
    const newCabinet=!git(repo,'ls-tree',baseSha,'--',dir.slice(0,-1));
    let initial=[];
    if(newCabinet){
      if(kind==='review')throw Error('Сначала опубликуйте первое занятие.');
      initial=seed(repo,root,student);
      fs.mkdirSync(path.join(root,dir,'site/data/lessons'),{recursive:true});
    }else{
      checkout(repo,root,baseSha,dir);
    }
    const changed=kind==='lesson'?applyDraft(privateRoot(repo),root,student):[];
    if(!newCabinet&&!changed.length&&kind==='lesson'){
      const pinned=profile(root,student),local=profile(cabinetRoot(repo,student),student);
      if(JSON.stringify(pinned)!==JSON.stringify(local))
        throw Error('Программа в GitHub отличается от локальной. Обновите рабочую копию.');
    }
    if(!newCabinet&&kind==='review'&&!cabinets.has(student)){
      const pinned=profile(root,student),local=profile(cabinetRoot(repo,student),student);
      if(!pinned||!local||pinned.name!==local.name||pinned.subject!==local.subject||pinned.owner!==local.owner)
        throw Error('Код кабинета занят другой программой. Обновите копию.');
    }
    const ctx=context(root,studentId);
    if(kind==='review'){
      const result=reviewPlan({root,ctx,tex,pdf,date:form.lessonDate,baseSha});
      if(revision()!==baseSha||(expectedId!==undefined&&expectedId!==result.summary.id)){
        throw Error('Предпросмотр устарел. Повторите проверку');
      }
      return result;
    }
    const input = prepareLesson(tex,ctx,form,confirmation);
    if (input.needsReview) throw Error('Подтвердите сопоставление с КТП');
    const date = input.intent.lessonDate;
    const {base} = normalizeLessonDate(date);
    const page = site+base+'.html', meta = site+'data/lessons/'+date+'.lesson.json';
    const registry = site+'lesson-registry.js', index = site+'index.html';
    const uploads = new Map([[dir+'pdf_docs/'+base+'.pdf',pdf],[dir+'tex_docs/'+base+'.tex',tex]]);
    const file = p=>path.join(root,p);
    const exists = p=>fs.existsSync(file(p));
    const read = p=>fs.readFileSync(file(p));
    const before = new Map([registry,index,site+"dashboard.js"].filter(exists).map(p=>[p,read(p).toString()]));
    const repeated = exists(page) || exists(meta);
    if(repeated&&changed.length)throw Error('Сохраните новую программу вместе с новым уроком.');
    if (repeated && !(exists(page) && exists(meta))) throw Error('Неполная запись занятия');
    if(ctx.practice && input.intent.outcomes.length){
      const practiceDisposition=confirmation?.practice;
      if(!['manual','none'].includes(practiceDisposition))throw Error('Укажите решение по практике');
      const labels=new Map(ctx.catalog.data.groups.flatMap(g=>g.items.map(i=>[i.id,i.title])));
      const outcomes=input.intent.outcomes.map(({competencyId,evidenceAnchor,relation})=>({
        competencyId,evidenceAnchor,relation,label:labels.get(competencyId),practiceDisposition
      }));
      const record={version:1,studentId,lessonDate:date,outcomes};
      uploads.set(site+'data/practice-publications/'+date+'.json',Buffer.from(JSON.stringify(record,null,2)+'\n'));
    }
    const incoming = [];
    for (const [p,bytes] of uploads) {
      if (exists(p)) {
        if (!read(p).equals(bytes)) throw Error('Файл за эту дату уже существует с другим содержимым');
      } else {
        if (repeated) throw Error('Для существующего занятия требуется отдельное восстановление');
        fs.mkdirSync(path.dirname(file(p)),{recursive:true});
        fs.writeFileSync(file(p),bytes,{flag:'wx'});
        incoming.push(p);
      }
    }
    const plan = buildV2PublicationPlan({root,studentId,...input});
    if (!plan.executable || (repeated && plan.writes.length)) throw Error('Конфликт с опубликованным занятием');
    const allowed = new Set([page,meta,registry,index,site+'dashboard.js',site+'data/ktp-state.json']);
    if (plan.writes.some(w=>!allowed.has(w.path))) throw Error('План затрагивает посторонние файлы');
    const paths = incoming.concat(plan.writes.map(w=>w.path));
    const result = executeV2Publication({root,plan});
    if (result.rolledBack || !result.verification) throw Error('Проверка транзакции не пройдена');
    const source = (p,rev)=>rev==='base'?before.get(p):read(p).toString();
    if (paths.length && !pdfScope(paths,source,p=>p===page && repeated)?.pdf) {
      throw Error('Изменения выходят за границы PDF-занятия');
    }
    checkPdfLesson({student:studentId,date,read});
    const rows = loadLessonRegistry(file(registry));
    if (!source(index).includes('data-atlas-learning-coverage') ||
        (studentId==='filipp_luzianin' && projectPilotIndex(source(index),source(registry)) !== source(index)) ||
        !exists(site+rows[0].href)) throw Error('Проверьте ссылку на последнее занятие');
    const maps = execFileSync(process.execPath,[mapCheck,studentId],{
      cwd:root,env,timeout:30000,encoding:'utf8',stdio:['ignore','pipe','pipe']
    }).trim();
    // Return bytes only to the backend. The browser receives summary alone.
    if(newCabinet){
      // These two inventories are versioned with the first lesson, from the pinned base only.
      const baseline='pipeline/migration/baseline.json',roster='design-system/STUDENT_ROSTER.md';
      const spec={slug:student,name:profile(root,student).name,fingerprint:loadJson(file(site+'design.json'))};
      if(changed.length){
        // Do not publish discarded draft skills or an obsolete course description.
        initial=initial.filter(p=>p!==site+'competency-map-data.js');
        const {grade,program}=profile(root,student);
        fs.writeFileSync(file(index),renderHome({...spec,grade:grade+' класс',program,teacher:'Лёвин А. А.'},ctx.catalog.data.groups));
      }
      const original=p=>git(repo,'show',baseSha+':'+p)+'\n';
      for(const [p,content] of [[baseline,updateMigrationBaseline(original(baseline))],
          [roster,updateDesignRoster(original(roster),spec)]]){
        fs.mkdirSync(path.dirname(file(p)),{recursive:true});
        fs.writeFileSync(file(p),content,{flag:'wx'});
        initial.push(p);
      }
      paths.push(...initial.filter(p=>!paths.includes(p)));
    }
    paths.push(...changed.filter(p=>!paths.includes(p)));
    const files = paths.map(p=>({path:p,content:read(p)}));
    const summary = {baseSha,studentId,date,title:input.pdfTitle,latest:rows[0].date,
      repeated,newCabinet,programChanged:changed.length>0,maps,warnings:plan.warnings,changes:plan.changes,
      inputs:{pdf:sha(pdf),tex:sha(tex)},files:files.map(f=>({path:f.path,sha256:sha(f.content)}))};
    const id = sha(JSON.stringify([summary,input.intent]));
    if (revision() !== baseSha || (expectedId !== undefined && expectedId !== id)) {
      throw Error('Предпросмотр устарел. Повторите проверку');
    }
    return {summary:{...summary,id},files};
  } finally {
    fs.rmSync(temp,{recursive:true,force:true,maxRetries:3});
  }
}

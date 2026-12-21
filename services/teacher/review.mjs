// A lesson date is the link key. The date printed on the review can be later.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {isCalendarDate} from '../../pipeline/student/contract.mjs';
import {loadLessonRegistry} from '../../pipeline/student/publication-contract.mjs';
import {parseMarker,describe,decode,verifiedReview} from '../homework/materials.mjs';
import {sources,resolveReview} from '../homework/review-links.mjs';
import {Stop} from './github.mjs';

const hash=b=>createHash('sha256').update(b).digest('hex');
const ensure=(ok,message)=>{if(!ok)throw new Stop(message);};
export function assertPublicTex(tex){
  const text=new TextDecoder('utf-8',{fatal:true}).decode(tex);
  if (!text.includes('\\begin{document}') || !text.includes('\\end{document}') ||
      /github_pat_|gh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN [^\n]*PRIVATE KEY|teacherPrivateNote|privateComment|parentContact|private-review|HAOS-PRIVATE/i.test(text)) {
    throw new Stop('Проверьте полноту TeX и удалите закрытые данные перед публикацией.');
  }
  return text;
}

export function inspectReview(tex,{studentId,subject}){
  const text=assertPublicTex(tex);
  let meta;
  try{meta=parseMarker(text);}catch{throw new Stop('Проверьте JSON и границы блока HAOS после конца документа.');}
  ensure(meta?.format==='haos-material-2'&&meta.type==='review','Нужен TeX ревью с блоком HAOS версии 2. Проверьте, что выбрали ревью.');
  ensure(meta.subject===subject,'Предмет ревью отличается от выбранного.');
  const parts=typeof meta.assignmentId==='string'?meta.assignmentId.split('/'):[];
  ensure(parts.length===2&&parts[0]===studentId,'Ученик в ревью отличается от выбранного.');
  const key=parts[1];
  ensure(key==='auto'||(/^\d{4}-\d\d-\d\d(?:-[a-z0-9]+)*$/.test(key)&&isCalendarDate(key.slice(0,10))),'Проверьте дату исходного занятия в HAOS.');
  ensure(Number.isSafeInteger(meta.attempt)&&meta.attempt>=1&&meta.attempt<=999,'Проверьте номер попытки в HAOS.');
  return {lessonDate:key==='auto'?null:key.slice(0,10),attempt:meta.attempt};
}

export function reviewStem(date,attempt){
  return date.slice(2).split('-').reverse().join('.')+'-review'+(attempt===1?'':'-attempt-'+attempt);
}

// Validate the exact public payload that the HAOS main-branch importer consumes.
export function reviewPlan({root,ctx,tex,pdf,date,baseSha}){
  const {studentId,subject}=ctx;
  const {lessonDate,attempt}=inspectReview(tex,ctx);
  ensure(typeof date==='string'&&isCalendarDate(date)&&date.startsWith('20'),'Выберите исходное занятие.');
  ensure(!lessonDate||lessonDate===date,'Дата в ревью отличается от даты выбранного занятия.');
  const dir='students/'+studentId+'/',site=dir+'site/';
  const local=p=>path.join(root,p);
  const exists=p=>fs.existsSync(local(p));
  const read=p=>fs.readFileSync(local(p));
  const json=p=>JSON.parse(read(p).toString('utf8'));
  const lesson=loadLessonRegistry(local(site+'lesson-registry.js')).find(l=>l.date===date);
  ensure(lesson&&exists(site+lesson.href),'Занятие отсутствует в опубликованном архиве.');
  const stem=dir+'review_docs/'+reviewStem(date,attempt);
  const files=[{path:stem+'.tex',content:tex},{path:stem+'.pdf',content:pdf}];
  const file=describe(files[0].path);
  let data;
  try{
    data=decode(file,tex);
    if(data.automatic){
      const paths=fs.readdirSync(local(dir+'homework')).filter(key=>/^\d{4}-\d\d-\d\d(?:-[a-z0-9]+)*$/.test(key))
        .map(key=>dir+'homework/'+key+'/checklist-input.json').filter(exists);
      data=resolveReview(file,data,sources(studentId,paths,json));
    }
  }catch{throw new Stop('Проверьте блок HAOS ревью. Для автоматической привязки нужен один совпадающий чек-лист.');}
  ensure(data.checklist.startsWith(dir+'homework/'+date)&&exists(data.checklist),'Нет чек-листа HAOS для выбранного занятия. Проверьте дату и завершение обработки урока.');
  const checklist=json(data.checklist);
  ensure(checklist.plan.subject===subject,'Предмет чек-листа отличается от предмета ревью.');
  try{verifiedReview(data.sheet,checklist);}
  catch{throw new Stop('Сверьте с чек-листом все задания, номера, условия и статусы. Исключите закрытые поля.');}
  if(attempt>1){
    const previous=path.posix.dirname(data.checklist)+'/'+(attempt===2?'review-input.json':'attempts/'+(attempt-1)+'.json');
    ensure(exists(previous),'Предыдущая попытка ещё не зарегистрирована в HAOS.');
  }
  ensure(!exists(data.path)||isDeepStrictEqual(json(data.path),data.sheet),'В HAOS уже есть другое ревью с этим номером попытки.');
  const index=site+'data/homework-reviews.json';
  const manifest=exists(index)?json(index):{version:1,studentId,reviews:[]};
  ensure(manifest.version===1&&manifest.studentId===studentId&&Array.isArray(manifest.reviews),'Проверьте указатель ревью в кабинете.');
  const repeated=manifest.reviews.some(r=>r.date===date&&r.attempt===attempt);
  for(const f of files){
    ensure(repeated?exists(f.path)&&read(f.path).equals(f.content):!exists(f.path),
      'Для этой попытки уже есть другие материалы. Проверьте номер или выберите следующую попытку.');
  }
  if(repeated)files.length=0;
  else{
    manifest.reviews.push({date,attempt});
    files.push({path:index,content:Buffer.from(JSON.stringify(manifest,null,2)+'\n')});
  }
  const summary={kind:'review',baseSha,studentId,date,title:lesson.title,attempt,repeated,
    tasks:data.sheet.rows.length,warnings:[],inputs:{pdf:hash(pdf),tex:hash(tex)},
    files:files.map(f=>({path:f.path,sha256:hash(f.content)}))};
  return {summary:{...summary,id:hash(JSON.stringify(summary))},files};
}

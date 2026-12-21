import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {page} from './test-pdf.mjs';
import {stageLesson,reviewLessons} from './lesson-stage.mjs';
import {marker} from '../homework/ui/source.mjs';
import {ingest} from '../homework/ingest.mjs';
import {reviewScope} from '../../scripts/ci/lesson-cabinet-scope.mjs';

const student='filipp_luzianin',date='2026-12-15',dir='students/'+student+'/';
const task={stream:'exercise',number:1,part:0,statement:'Найдите скорость.'};
const checklist={teacherKey:null,timezone:null,hasFigures:false,
  plan:{version:1,studentKey:null,checklistId:null,subject:'physics',mode:'A',
    days:[{exercises:1,formulas:0,parts:[]}]},
  blocks:[{tasks:[{...task,obligation:null}]}]};
const sheet={format:'haos-unbound-1',rows:[{...task,practiceDate:null,status:'CORRECT',answerVerdict:'correct',solutionVerdict:'correct'}]};
function tex(patch={}){
  return Buffer.from('\\begin{document}Review\\end{document}\n'+marker({
    format:'haos-material-2',type:'review',assignmentId:student+'/'+date,attempt:1,
    subject:'physics',input:sheet,...patch}));
}
function fixture(t){
  const repository=fs.mkdtempSync(path.join(os.tmpdir(),'review '));
  t.after(()=>fs.rmSync(repository,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',['-c','user.name=Test','-c','user.email=test@example.invalid',...args],{cwd:repository,encoding:'utf8'}).trim();
  function write(p,bytes){
    const dest=path.join(repository,p);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,bytes);
  }
  for(const name of ['student-contract.json','site/data/ktp-plan.json','site/data/competency-catalog.json']){
    write(dir+name,fs.readFileSync(dir+name));
  }
  write(dir+'site/lesson-registry.js','export const LESSONS='+JSON.stringify([{date,title:'Скорость',href:'15.12.26.html'}])+';');
  write(dir+'site/15.12.26.html','<h1>Скорость</h1>');
  write(dir+'homework/'+date+'/checklist-input.json',JSON.stringify(checklist));
  const commit=()=>{git('add','.');git('commit','-qm','fixture');};
  git('init','-q');commit();
  return {write,commit,git,input:{repository,student,kind:'review',tex:tex(),pdf:page(),form:{lessonDate:date}}};
}

test('Review preview, HAOS ingestion, idempotency and second attempt',t=>{
  const {input,git,write,commit}=fixture(t);
  assert.deepEqual(reviewLessons(input.repository,student),[{date,title:'Скорость'}]);
  const {files,summary}=stageLesson(input);
  assert.equal(summary.tasks,1);
  assert.equal(git('status','--porcelain'),'');
  assert.equal(files.length,3);
  assert.equal(stageLesson({...input,expectedId:summary.id}).summary.id,summary.id);
  assert.throws(()=>stageLesson({...input,expectedId:'wrong'}),/устарел/);
  const bytes=new Map(files.map(f=>[f.path,f.content]));
  const paths=[...bytes.keys()];
  assert.equal(reviewScope(paths,p=>bytes.get(p).toString(),()=>false).student,student);
  assert.equal(reviewScope([...paths,'other'],()=>'',()=>false),null);
  const docs=new Map([[dir+'homework/'+date+'/checklist-input.json',checklist]]);
  ingest(paths,p=>bytes.get(p),{read:p=>docs.get(p),create:(p,v)=>docs.set(p,v)});
  assert.deepEqual(docs.get(dir+'homework/'+date+'/review-input.json'),sheet);
  for(const f of files)write(f.path,f.content);
  commit();
  assert.equal(stageLesson(input).files.length,0);
  assert.throws(()=>stageLesson({...input,tex:Buffer.concat([Buffer.from('% extra\n'),input.tex])}),/другие материалы/);
  const second={...input,tex:tex({attempt:2})};
  assert.throws(()=>stageLesson(second),/Предыдущая/);
  write(dir+'homework/'+date+'/review-input.json',JSON.stringify(sheet));commit();
  const next=stageLesson(second);
  assert.ok(next.files[1].path.endsWith('-attempt-2.pdf'));
  assert.deepEqual(JSON.parse(next.files[2].content).reviews,[{date,attempt:1},{date,attempt:2}]);
});
test('Reject cross-student, mismatched tasks, private fields, wrong date and invalid PDF',t=>{
  const {input}=fixture(t);
  for(const patch of [{subject:'math'},{assignmentId:'other/'+date},{attempt:0},
    {input:{...sheet,notes:'private'}},{input:{...sheet,rows:[{...sheet.rows[0],statement:'Другая задача'}]}}]){
    assert.throws(()=>stageLesson({...input,tex:tex(patch)}));
  }
  assert.throws(()=>stageLesson({...input,form:{lessonDate:'2026-12-16'}}),/Дата/);
  assert.throws(()=>stageLesson({...input,pdf:Buffer.from('bad')}),/PDF/);
  assert.equal(stageLesson({...input,tex:tex({assignmentId:student+'/auto'})}).summary.date,date);
});

test('teacher HTTP form previews only the selected homework, without writing or returning answers',async t=>{
  const {input,git}=fixture(t);
  const {startTeacher}=await import('./server.mjs');
  const app=await startTeacher(input.repository);
  t.after(()=>app.close());
  const first=await fetch(app.url,{redirect:'manual'});
  const cookie=first.headers.get('set-cookie').split(';')[0];
  const origin=new URL(app.url).origin;
  const html=await (await fetch(origin+'/teacher/',{headers:{cookie}})).text();
  const token=html.match(/name="atlas-session" content="(\w+)"/)[1];
  const catalog=await (await fetch(origin+'/teacher/api/catalog?student='+student+'&kind=review',{headers:{cookie}})).json();
  assert.equal(catalog.lessons[0].date,date);
  const data=new FormData();
  data.set('student',student);data.set('kind','review');
  data.set('tex',new File([input.tex],'проверка.tex'));
  const post=path=>fetch(origin+'/teacher/api/'+path,{method:'POST',body:data,
    headers:{origin,cookie,'X-Atlas-Session':token}});
  const inspection=await (await post('inspect')).json();
  assert.deepEqual(inspection,{lessonDate:date,attempt:1});
  data.set('pdf',new File([input.pdf],'проверка.pdf'));
  data.set('form',JSON.stringify(input.form));
  const result=await (await post('preview')).json();
  assert.equal(result.kind,'review',result.error);
  assert.equal(result.tasks,1);
  assert.equal(result.files.length,3);
  assert.ok(!JSON.stringify(result).includes(task.statement));
  assert.equal(git('status','--porcelain'),'');
});

test('first review creates a new branch and PR, only a missing publication ref is optional',async()=>{
  const {github,repo,openPull}=await import('./github.mjs');
  const baseSha='a'.repeat(40),head='b'.repeat(40);
  const job={kind:'review',branch:'teacher-review/demo/2026-12-10-test',studentId:'demo',date:'2026-12-10',baseSha};
  const source={full_name:repo};
  let branch;
  const api=github('test',async(url,{method,body})=>{
    const route=url.split(repo+'/')[1];
    const input=body&&JSON.parse(body);
    const ok=value=>Response.json(value);
    if(route==='git/ref/heads/main')return ok({object:{sha:baseSha}});
    if(route.startsWith('pulls?'))return ok([]);
    if(route==='git/commits/'+baseSha)return ok({tree:{sha:baseSha}});
    if(route==='git/blobs')return ok({sha:'c'.repeat(40)});
    if(route==='git/trees'){
      assert.deepEqual(input.tree.map(x=>x.path),files.map(x=>x.path));
      return ok({sha:'d'.repeat(40)});
    }
    if(route==='git/ref/heads/'+job.branch||route==='git/ref/heads/other')return new Response(null,{status:404});
    assert.equal(method,'POST');
    if(route==='git/commits')return ok({sha:head});
    if(route==='git/refs'){branch=input.ref;return ok({});}
    if(route==='pulls'){
      assert.equal(branch,'refs/heads/'+job.branch);
      assert.match(input.title,/Ревью/);
      return ok({number:101,head:{ref:input.head,sha:head,repo:source},base:{ref:'main',repo:source}});
    }
    assert.fail(route);
  });
  const files=['review_docs/10.12.26-review.tex','review_docs/10.12.26-review.pdf','site/data/homework-reviews.json']
    .map(name=>({path:'students/demo/'+name,content:Buffer.from(name)}));
  await openPull(api,job,files,()=>{});
  assert.equal(job.number,101);
  await assert.rejects(api('git/ref/heads/other'),/404/);
});

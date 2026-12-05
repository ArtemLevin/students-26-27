import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {inventory,json,read,load,PROGRESS} from './inventory.mjs';
import {applyBatch,planBatch,validateManifest} from './apply.mjs';
import {validateStudentPackage} from '../student/contract.mjs';

const studentId='test_student',dates=['2026-09-10','2026-09-12'];
const quote='Теорема Пифагора: квадрат гипотенузы равен сумме квадратов катетов.';
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'heatmap-audit-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const base='students/'+studentId+'/',site=base+'site/',data=site+'data/';
  function write(p,value){const f=path.join(root,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,typeof value==='string'?value:json(value));return f;}
  write(PROGRESS,{version:1,baseline:{},lessons:{},batches:{}});
  write(base+'student-contract.json',{version:2,studentId,studentName:'Test',program:'Math',planning:{mode:'rolling',plan:'site/data/ktp-plan.json',state:'site/data/ktp-state.json'},lessons:{registry:'site/lesson-registry.js',metadataDir:'site/data/lessons'},competencies:{catalog:'site/data/competency-catalog.json',mastery:'site/data/mastery-state.json'},practice:{config:null}});
  write(data+'ktp-plan.json',{version:1,studentId,programVersion:'1',lessons:[]});
  const ktp=write(data+'ktp-state.json',{version:1,studentId,programVersion:'1',updated:'2026-09-12',records:{}});
  const mastery=write(data+'mastery-state.json',{version:1,studentId,updated:'2026-09-12',levels:{old_skill:{level:3,sourcePath:'site/data/mastery-state.json',sourceKind:'teacher-mastery',basis:'Explicit prior assessment'}}});
  write(data+'competency-catalog.json',{version:1,studentId,groups:[{id:'geometry',name:'Geometry',items:[{id:'old_skill',title:'Прямоугольный треугольник'},{id:'new_skill',title:'Теорема Пифагора'},{id:'other_skill',title:'Гипотенуза'}]}]});
  const metadata=dates.map((date,i)=>{
    const stem=date.slice(8)+'.'+date.slice(5,7)+'.26';
    const value={version:1,studentId,date,title:'Lesson '+i,summary:'Geometry',topics:['Geometry'],ktpRefs:[],outcomes:[{competencyId:'old_skill',evidenceAnchor:'theory',relation:'touched',masteryClaim:null}],legacyOutcomes:[{label:'Historical teacher evidence',level:2,tone:'good',practiceDisposition:'manual'}],materials:{html:stem+'.html',tex:'../tex_docs/'+stem+'.tex'}};
    write(data+'lessons/'+date+'.lesson.json',value);write(site+stem+'.html','<main><section id="theory">Треугольник</section><section id="pythagoras">'+quote+'</section></main>');
    write(base+'tex_docs/'+stem+'.tex','\\section{Geometry}\n'+quote+'\n');
    return value;
  });
  const registry=write(site+'lesson-registry.js','export const LESSONS='+JSON.stringify(metadata.map(m=>({date:m.date,ktpRefs:m.ktpRefs,href:m.materials.html,title:m.title,navTitle:m.title,navSubtitle:m.summary,summary:m.summary,topics:m.topics,outcomes:[...m.outcomes.map(({masteryClaim,...o})=>o),...m.legacyOutcomes],materials:m.materials})).reverse(),null,2)+';\n');
  const intent=write('pipeline/publication-intents/'+studentId+'/'+dates[0]+'.json',{version:1,studentId,lessonDate:dates[0],topics:['Geometry'],actualSummary:'Geometry',ktpMatches:[],outcomes:[{...metadata[0].outcomes[0],confidence:'exact',decision:'apply',basis:'Existing'}],warnings:[]});
  const practice=write(data+'practice-publications/'+dates[0]+'.json',{version:1,studentId,lessonDate:dates[0],outcomes:[{competencyId:'old_skill',evidenceAnchor:'theory',relation:'touched',label:'Old',practiceDisposition:'manual'}]});
  validateStudentPackage({root,studentId});
  function manifest(){
    const report=inventory(root,{limit:50,includeSources:true});
    return {version:1,batchId:'test-batch',reviewer:'QA',lessons:report.pack.lessons.map(l=>({studentId,date:l.date,fingerprints:l.fingerprints,reviewStatus:'complete',unresolved:[],additions:[{competencyId:'new_skill',evidenceAnchor:'pythagoras',basis:'The theorem is explicitly stated.',sourceQuote:quote,confidence:'exact',decision:'apply',practiceDisposition:'manual'}]}))};
  }
  return {root,mastery,ktp,registry,intent,practice,manifest,metadata,write,base};
}
test('inventory and atomic batch: two lessons, source preservation, intent/practice sync and idempotence',t=>{
  const f=fixture(t),m=f.manifest(),beforeMastery=read(f.mastery),beforeKtp=read(f.ktp),beforeRegistry=read(f.registry);
  const draft=planBatch(f.root,m);assert.equal(draft.report.added,2);assert.equal(read(f.registry),beforeRegistry);assert.equal(load(path.join(f.root,PROGRESS)).batches['test-batch'],undefined);
  const report=applyBatch(f.root,m,{dryRun:false});assert.equal(report.added,2);assert.equal(read(f.mastery),beforeMastery);assert.equal(read(f.ktp),beforeKtp);
  assert.equal(load(f.intent).outcomes.length,2);assert.equal(load(f.practice).outcomes.length,2);
  validateStudentPackage({root:f.root,studentId});
  for(const date of dates){const meta=load(path.join(f.root,f.base,'site/data/lessons',date+'.lesson.json'));assert.equal(meta.outcomes.length,2);assert.equal(meta.outcomes[1].masteryClaim,null);assert.deepEqual(meta.legacyOutcomes,f.metadata[0].legacyOutcomes);}
  assert.equal(inventory(f.root).counts.complete,2);assert.equal(inventory(f.root).queueSize,0);
  assert.equal(applyBatch(f.root,m,{dryRun:false}).alreadyApplied,true);
  m.reviewer='Changed reviewer';assert.throws(()=>planBatch(f.root,m),/Batch ID already used/);
});
test('stale input aborts whole batch without writing',t=>{
  const f=fixture(t),m=f.manifest(),before=read(f.registry),progress=read(path.join(f.root,PROGRESS));
  f.write(f.base+'tex_docs/10.09.26.tex',quote+' changed');
  assert.throws(()=>applyBatch(f.root,m,{dryRun:false}),/Stale reviewed inputs/);
  assert.equal(read(f.registry),before);assert.equal(read(path.join(f.root,PROGRESS)),progress);assert.equal(fs.existsSync(path.join(f.root,'.heatmap-audit.lock')),false);
});
test('unknown skill, nonexistent anchor, invented source and duplicate existing skill are rejected',t=>{
  const f=fixture(t);
  for(const [edit,error] of [
    [a=>a.competencyId='absent',/Unknown competency/],
    [a=>a.evidenceAnchor='invented',/Missing actual HTML anchor/],
    [a=>a.sourceQuote='Invented proof with no source',/Quoted TeX evidence not found/],
    [a=>a.competencyId='old_skill',/already has canonical evidence/],
    [a=>a.confidence='probable',/Only exact/],
    [a=>a.masteryClaim={level:4},/unexpected fields/]
  ]){const m=f.manifest();edit(m.lessons[0].additions[0]);assert.throws(()=>planBatch(f.root,m),error);}
});
test('draft manifests and unjustified complete statuses rejected; partial remains in queue',t=>{
  const f=fixture(t),m=f.manifest();
  m.reviewer='REVIEW REQUIRED';assert.throws(()=>validateManifest(m),/unreviewed draft/);m.reviewer='QA';
  m.lessons[0].unresolved=['Catalog gap'];assert.throws(()=>validateManifest(m),/Complete review/);
  m.lessons[0].reviewStatus='partial';applyBatch(f.root,m,{dryRun:false});
  assert.equal(inventory(f.root).queueSize,1);
});
test('zero additions can certify a reviewed lesson and later source edits reopen it',t=>{
  const f=fixture(t),m=f.manifest();m.lessons=m.lessons.slice(0,1);m.lessons[0].additions=[];
  const old=read(f.registry);applyBatch(f.root,m,{dryRun:false});assert.equal(read(f.registry),old);
  assert.equal(inventory(f.root).counts.complete,1);
  const date=m.lessons[0].date,stem=date.slice(8)+'.'+date.slice(5,7)+'.26';
  f.write(f.base+'tex_docs/'+stem+'.tex',quote+' Additional material');
  assert.equal(inventory(f.root).counts.stale,1);
});

test('Git export produces one exact write-set and rejects unrelated dirty files',t=>{
  const f=fixture(t),git=(...args)=>execFileSync('git',args,{cwd:f.root,encoding:'utf8'}).trim();
  git('init','-q');git('config','user.name','Audit Test');git('config','user.email','audit@example.invalid');git('add','.');git('commit','-qm','Fixture');
  const baseCommit=git('rev-parse','HEAD'),baseTree=git('rev-parse','HEAD^{tree}');
  const report=applyBatch(f.root,f.manifest(),{dryRun:false});
  const reportFile=f.write('audit-out/application.json',report),out=path.join(f.root,'audit-out/write-set.json');
  const script=fileURLToPath(new URL('../../scripts/heatmap-export.mjs',import.meta.url));
  const run=()=>execFileSync(process.execPath,[script,'--report',reportFile,'--out',out],{cwd:f.root,encoding:'utf8',stdio:['ignore','pipe','pipe']});
  run();const exported=load(out);
  assert.equal(exported.baseCommitSha,baseCommit);assert.equal(exported.baseTreeSha,baseTree);
  assert.deepEqual(exported.writes.map(w=>w.path).sort(),report.files);
  assert.ok(exported.writes.every(w=>w.mode==='100644'&&w.type==='blob'&&w.content===read(path.join(f.root,w.path))));
  fs.appendFileSync(f.mastery,'\n');assert.throws(run);
});

for(const suffix of ['.intent.json','.publication-intent.json']){
  test('lesson-local intent parity '+suffix,t=>{
    const f=fixture(t),m=f.manifest();
    const local=path.join(f.root,f.base,'site/data/lessons',dates[0]+suffix);
    fs.renameSync(f.intent,local);
    applyBatch(f.root,m,{dryRun:false});
    assert.equal(load(local).outcomes.length,2);
    assert.equal(load(local).outcomes[1].competencyId,'new_skill');
  });
}
test('new-only queue excludes recorded partial reviews without marking them complete',t=>{
  const f=fixture(t),m=f.manifest();m.lessons=m.lessons.slice(0,1);m.lessons[0].reviewStatus='partial';m.lessons[0].unresolved=['Catalog gap'];
  applyBatch(f.root,m,{dryRun:false});
  assert.equal(inventory(f.root).queueSize,2);
  assert.equal(inventory(f.root,{newOnly:true}).queueSize,1);
});

test('teacher exclusions reject manifests before any writes',t=>{
  const f=fixture(t),m=f.manifest();m.lessons[0].studentId='marina';
  assert.throws(()=>planBatch(f.root,m),/Excluded cabinet/);
});

// Cabinet-local intent layouts used by production publication workflows.
for(const dir of ['publication-intents','site/data/publication-intents','site/data/lesson-publication-intents']){
  test('cabinet publication intent parity '+dir,t=>{
    const f=fixture(t),m=f.manifest(),local=path.join(f.root,f.base,dir,dates[0]+'.json');
    fs.mkdirSync(path.dirname(local),{recursive:true});fs.renameSync(f.intent,local);
    const original=load(local).outcomes[0],beforeMastery=read(f.mastery),beforeKtp=read(f.ktp);
    const plan=planBatch(f.root,m);assert.ok(plan.guards.has(local));assert.ok(plan.writes.has(local));assert.equal(load(local).outcomes.length,1);
    applyBatch(f.root,m,{dryRun:false});
    const outcomes=load(local).outcomes;assert.equal(outcomes.length,2);assert.deepEqual(outcomes[0],original);
    assert.equal(outcomes[1].competencyId,'new_skill');assert.equal(outcomes[1].relation,'touched');assert.equal(outcomes[1].masteryClaim,null);
    assert.equal(read(f.mastery),beforeMastery);assert.equal(read(f.ktp),beforeKtp);
  });
}
test('ambiguous intent paths block the entire batch before writes',t=>{
  const f=fixture(t),m=f.manifest(),local=path.join(f.root,f.base,'site/data/publication-intents',dates[0]+'.json');
  fs.mkdirSync(path.dirname(local),{recursive:true});fs.copyFileSync(f.intent,local);
  const registry=read(f.registry),ledger=read(path.join(f.root,PROGRESS)),intent=read(f.intent);
  assert.throws(()=>applyBatch(f.root,m,{dryRun:false}),/Multiple publication intents/);
  assert.equal(read(f.registry),registry);assert.equal(read(path.join(f.root,PROGRESS)),ledger);assert.equal(read(f.intent),intent);assert.equal(read(local),intent);
});

// Historical date-stem layouts used by Sofia physics and Xenia.
for(const relative of ['12.09.26.intent.json','review_docs/12.09.26.lesson-publication-intent.json']){
  test('historical cabinet intent parity '+relative,t=>{
    const f=fixture(t),m=f.manifest();
    const [year,month,day]=dates[0].split('-');
    const local=path.join(f.root,f.base,relative.replace('12.09.26',day+'.'+month+'.'+year.slice(-2)));
    fs.mkdirSync(path.dirname(local),{recursive:true});fs.renameSync(f.intent,local);
    const original=load(local).outcomes[0],beforeMastery=read(f.mastery),beforeKtp=read(f.ktp);
    const plan=planBatch(f.root,m);assert.ok(plan.guards.has(local));assert.ok(plan.writes.has(local));assert.equal(load(local).outcomes.length,1);
    applyBatch(f.root,m,{dryRun:false});
    const outcomes=load(local).outcomes;assert.equal(outcomes.length,2);assert.deepEqual(outcomes[0],original);
    assert.equal(outcomes[1].competencyId,'new_skill');assert.equal(outcomes[1].relation,'touched');assert.equal(outcomes[1].masteryClaim,null);
    assert.equal(read(f.mastery),beforeMastery);assert.equal(read(f.ktp),beforeKtp);
  });
}
test('historical intent collision fails closed',t=>{
  const f=fixture(t),m=f.manifest(),[year,month,day]=dates[0].split('-'),stem=day+'.'+month+'.'+year.slice(-2);
  const local=path.join(f.root,f.base,'review_docs',stem+'.lesson-publication-intent.json');
  fs.mkdirSync(path.dirname(local),{recursive:true});fs.copyFileSync(f.intent,local);
  const registry=read(f.registry),ledger=read(path.join(f.root,PROGRESS)),intent=read(f.intent);
  assert.throws(()=>applyBatch(f.root,m,{dryRun:false}),/Multiple publication intents/);
  assert.equal(read(f.registry),registry);assert.equal(read(path.join(f.root,PROGRESS)),ledger);assert.equal(read(f.intent),intent);assert.equal(read(local),intent);
});

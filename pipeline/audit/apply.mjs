import fs from 'node:fs';
import path from 'node:path';
import {validateStudentPackage,validateLessonMetadataData,validateKtpPlanData,resolveStudentContractPath} from '../student/contract.mjs';
import {parseLessonRegistrySource,validateLessonPublicationIntentData,assertEvidenceAnchors} from '../student/publication-contract.mjs';
import {deriveRegistrySource} from '../student/publish/registry.mjs';
import {parsePracticePublication,assertPracticePublicationReady} from '../student/publish/practice-enrichment.mjs';
import {PROGRESS,json,sha,read,load,same,key,outcomeKey,requireThat,studentContext,lessonSnapshot,anchorIds,readProgress,studentIdOK,EXCLUDED_CABINETS} from './inventory.mjs';

const plain=o=>o&&typeof o==='object'&&!Array.isArray(o);
function fields(o,required,optional=[],label='record'){
  requireThat(plain(o),label+' must be an object');
  requireThat(required.every(k=>Object.hasOwn(o,k))&&Object.keys(o).every(k=>required.includes(k)||optional.includes(k)),label+' has missing or unexpected fields');
}
const nonempty=s=>typeof s==='string'&&s.trim().length>0;
const stable=o=>Array.isArray(o)?o.map(stable):plain(o)?Object.fromEntries(Object.keys(o).sort().map(k=>[k,stable(o[k])])):o;
const equivalent=(a,b)=>same(stable(a),stable(b));
const fingerprintOK=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
function compareFingerprints(a,b){return ['metadata','tex','html','catalog'].every(k=>a?.[k]===b?.[k]);}
export function validateManifest(m){
  fields(m,['version','batchId','reviewer','lessons'],[],'manifest');
  requireThat(m.version===1&&typeof m.batchId==='string'&&/^[a-z0-9][a-z0-9_-]{0,79}$/.test(m.batchId)&&nonempty(m.reviewer)&&m.reviewer!=='REVIEW REQUIRED'&&m.batchId!=='replace-with-unique-id','Invalid batch identity or unreviewed draft');
  requireThat(Array.isArray(m.lessons)&&m.lessons.length>=1&&m.lessons.length<=100,'Batch must contain 1–100 lessons');
  const seen=new Set();
  for(const l of m.lessons){
    fields(l,['studentId','date','fingerprints','reviewStatus','additions','unresolved'],[],'lesson review');
    requireThat(!EXCLUDED_CABINETS.has(l.studentId),'Excluded cabinet: '+l.studentId);
    requireThat(studentIdOK(l.studentId)&&typeof l.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(l.date),'Invalid lesson identity');
    requireThat(!seen.has(key(l.studentId,l.date)),'Duplicate lesson in batch');seen.add(key(l.studentId,l.date));
    fields(l.fingerprints,['metadata','tex','html','catalog'],[],'fingerprints');
    requireThat(Object.values(l.fingerprints).every(fingerprintOK),'Invalid SHA-256 fingerprint');
    requireThat(['complete','partial'].includes(l.reviewStatus)&&Array.isArray(l.additions)&&Array.isArray(l.unresolved),'Invalid review status');
    requireThat(l.unresolved.every(x=>typeof x==='string'&&x.trim()&&x.length<=2000),'Unresolved entries must explain a concrete gap');
    requireThat((l.reviewStatus==='complete')===(l.unresolved.length===0),'Complete review requires no unresolved items; partial requires a reason');
    const ids=new Set();
    for(const a of l.additions){
      fields(a,['competencyId','evidenceAnchor','basis','sourceQuote','confidence','decision','practiceDisposition'],[],'reviewed addition');
      requireThat(nonempty(a.competencyId)&&/^[A-Za-z][A-Za-z0-9_-]*$/.test(a.evidenceAnchor)&&nonempty(a.basis)&&a.basis.length<=1000,'Invalid reviewed addition');
      requireThat(nonempty(a.sourceQuote)&&a.sourceQuote.length>=12&&a.sourceQuote.length<=1000,'A verbatim TeX excerpt (12–1000 chars) is required');
      requireThat(a.confidence==='exact'&&a.decision==='apply'&&a.practiceDisposition==='manual','Only exact reviewed coverage with manual practice is supported');
      requireThat(!ids.has(a.competencyId),'Duplicate skill in lesson review');ids.add(a.competencyId);
    }
  }
  return m;
}
function stageIntent({root,ctx,s,additions,stage,guard}){
  const [year,month,day]=s.metadata.date.split('-');
  const stem=`${day}.${month}.${year.slice(-2)}`;
  const files=[
    path.join(root,'pipeline','publication-intents',ctx.id,s.metadata.date+'.json'),
    path.join(root,'pipeline','intents',ctx.id+'-'+s.metadata.date+'.json'),
    path.join(ctx.base,'publication-intents',s.metadata.date+'.json'),
    path.join(ctx.base,'site','data','publication-intents',s.metadata.date+'.json'),
    path.join(ctx.base,'site','data','lesson-publication-intents',s.metadata.date+'.json'),
    path.join(ctx.base,stem+'.intent.json'),
    path.join(ctx.base,'review_docs',stem+'.lesson-publication-intent.json'),
    path.join(ctx.metadataDir,s.metadata.date+'.intent.json'),
    path.join(ctx.metadataDir,s.metadata.date+'.publication-intent.json')
  ];
  for(const file of files)guard(file);
  const existing=files.filter(f=>fs.existsSync(f));
  requireThat(existing.length<=1,'Multiple publication intents: '+ctx.id+' '+s.metadata.date);
  if(!existing.length)return;
  const file=existing[0],intent=load(file),plan=validateKtpPlanData(load(resolveStudentContractPath(root,ctx.id,ctx.contract.planning.plan)),{studentId:ctx.id});
  validateLessonPublicationIntentData(intent,{studentId:ctx.id,plan,competencyIds:ctx.catalog.ids});
  requireThat(intent.lessonDate===s.metadata.date,'Publication intent date mismatch');
  const projected=intent.outcomes.filter(o=>o.decision==='apply').map(o=>({competencyId:o.competencyId,evidenceAnchor:o.evidenceAnchor,relation:o.relation,masteryClaim:o.masteryClaim}));
  requireThat(equivalent(projected,s.metadata.outcomes),'Existing publication intent differs from canonical outcomes; manual reconciliation required');
  for(const a of additions){
    requireThat(!intent.outcomes.some(o=>o.competencyId===a.competencyId),'Existing non-applied intent for skill requires manual reconciliation');
    intent.outcomes.push({competencyId:a.competencyId,evidenceAnchor:a.evidenceAnchor,relation:'touched',confidence:'exact',decision:'apply',masteryClaim:null,basis:a.basis});
  }
  validateLessonPublicationIntentData(intent,{studentId:ctx.id,plan,competencyIds:ctx.catalog.ids});
  stage(file,json(intent));
}
function stagePractice({ctx,s,additions,metadata,stage,guard}){
  const file=path.join(path.dirname(ctx.registryPath),'data','practice-publications',metadata.date+'.json');
  guard(file);
  if(!fs.existsSync(file))return;
  const old=load(file);
  parsePracticePublication(json(old),{studentId:ctx.id,lessonDate:metadata.date,outcomes:s.metadata.outcomes});
  old.outcomes.push(...additions.map(a=>({competencyId:a.competencyId,evidenceAnchor:a.evidenceAnchor,relation:'touched',label:ctx.titles.get(a.competencyId),practiceDisposition:'manual'})));
  parsePracticePublication(json(old),{studentId:ctx.id,lessonDate:metadata.date,outcomes:metadata.outcomes});
  stage(file,json(old));
}
export function planBatch(root,manifest){
  root=path.resolve(root);validateManifest(manifest);
  const progressPath=path.join(root,PROGRESS),progress=readProgress(root),digest=sha(json(manifest));
  if(Object.hasOwn(progress.batches,manifest.batchId)){
    requireThat(progress.batches[manifest.batchId].manifestHash===digest,'Batch ID already used with different manifest');
    return {alreadyApplied:true,report:{batchId:manifest.batchId,alreadyApplied:true,files:[],added:0},writes:new Map(),guards:new Map()};
  }
  const contexts=new Map(),writes=new Map(),guards=new Map(),results=[];
  const guard=f=>{if(!guards.has(f))guards.set(f,fs.existsSync(f)?sha(fs.readFileSync(f)):null);};
  const stage=(f,content)=>{guard(f);if(!fs.existsSync(f)||read(f)!==content)writes.set(f,content);else writes.delete(f);};
  guard(progressPath);
  for(const review of manifest.lessons){
    const id=review.studentId,date=review.date;
    let ctx=contexts.get(id);
    if(!ctx){
      ctx=studentContext(root,id);contexts.set(id,ctx);
      // One full contract validation per student before and after the batch.
      validateStudentPackage({root,studentId:id});
      [ctx.contractPath,ctx.catalogPath,ctx.registryPath,ctx.masteryPath,ctx.ktpPath,resolveStudentContractPath(root,id,ctx.contract.planning.plan)].forEach(guard);
    }
    const s=lessonSnapshot(ctx,date);
    [s.metadataPath,s.texPath,s.htmlPath].forEach(guard);
    requireThat(compareFingerprints(review.fingerprints,s.fingerprints),'Stale reviewed inputs: '+key(id,date));
    const metadata=structuredClone(s.metadata),anchors=new Set(anchorIds(s.html)),existing=new Set(metadata.outcomes.map(o=>o.competencyId));
    for(const a of review.additions){
      requireThat(ctx.catalog.ids.has(a.competencyId),'Unknown competency '+a.competencyId+'; catalog proposal required');
      requireThat(anchors.has(a.evidenceAnchor),'Missing actual HTML anchor '+a.evidenceAnchor);
      requireThat(s.tex.includes(a.sourceQuote),'Quoted TeX evidence not found: '+a.competencyId);
      requireThat(!existing.has(a.competencyId),'Skill already has canonical evidence in this lesson: '+a.competencyId);
      existing.add(a.competencyId);
      metadata.outcomes.push({competencyId:a.competencyId,evidenceAnchor:a.evidenceAnchor,relation:'touched',masteryClaim:null});
    }
    validateLessonMetadataData(metadata,{studentId:id});
    assertEvidenceAnchors(s.html,metadata.outcomes);
    let nextFingerprint=s.fingerprints;
    if(review.additions.length){
      const enriched=review.additions.map(a=>({competencyId:a.competencyId,evidenceAnchor:a.evidenceAnchor,relation:'touched',label:ctx.titles.get(a.competencyId),practiceDisposition:'manual'}));
      const source=writes.get(ctx.registryPath)??ctx.registrySource;
      const next=deriveRegistrySource({source,metadata,practiceOutcomes:enriched});
      if(ctx.contract.practice.config&&fs.existsSync(path.join(path.dirname(ctx.registryPath),'data','practice-publications',date+'.json')))assertPracticePublicationReady(next.record,{outcomes:metadata.outcomes});
      const previous=JSON.parse(JSON.stringify(parseLessonRegistrySource(source))),after=JSON.parse(JSON.stringify(parseLessonRegistrySource(next.source)));
      requireThat(same(previous.filter(l=>l.date!==date),after.filter(l=>l.date!==date)),'Unrelated registry records changed');
      requireThat(same(s.metadata.outcomes,metadata.outcomes.slice(0,s.metadata.outcomes.length)),'Existing outcomes changed');
      requireThat(same(s.metadata.legacyOutcomes,metadata.legacyOutcomes),'Legacy outcomes changed');
      stageIntent({root,ctx,s,additions:review.additions,stage,guard});
      stagePractice({ctx,s,additions:review.additions,metadata,stage,guard});
      stage(s.metadataPath,json(metadata));stage(ctx.registryPath,next.source);
      nextFingerprint={...s.fingerprints,metadata:sha(json(metadata))};
    }
    progress.lessons[key(id,date)]={status:review.reviewStatus,fingerprints:nextFingerprint,batchId:manifest.batchId,added:review.additions.length,unresolved:review.unresolved};
    results.push({studentId:id,date,added:review.additions.length,status:review.reviewStatus,unresolved:review.unresolved});
  }
  const report={batchId:manifest.batchId,lessons:results,added:results.reduce((n,r)=>n+r.added,0),students:[...contexts.keys()]};
  progress.batches[manifest.batchId]={manifestHash:digest,lessonCount:results.length,added:report.added};
  stage(progressPath,json(progress));
  const overlay=Object.create(fs);
  overlay.readFileSync=(file,options)=>{
    const value=writes.get(path.resolve(file));
    if(value===undefined)return fs.readFileSync(file,options);
    return options==='utf8'||options?.encoding==='utf8'?value:Buffer.from(value);
  };
  for(const id of contexts.keys())validateStudentPackage({root,studentId:id,fsView:overlay});
  for(const ctx of contexts.values())requireThat(!writes.has(ctx.masteryPath)&&!writes.has(ctx.ktpPath)&&!writes.has(ctx.catalogPath),'Protected authority write');
  report.files=[...writes.keys()].map(f=>path.relative(root,f).replaceAll('\\','/')).sort();
  return {report,writes,guards,alreadyApplied:false};
}
function replaceFile(file,content){
  const temp=file+'.heatmap-audit-'+process.pid+'.tmp';
  try{fs.writeFileSync(temp,content,{flag:'wx'});fs.renameSync(temp,file);}
  finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
}
export function applyBatch(root,manifest,{dryRun=true}={}){
  root=path.resolve(root);
  if(dryRun)return planBatch(root,manifest).report;
  const lock=path.join(root,'.heatmap-audit.lock');
  const fd=fs.openSync(lock,'wx');
  try{
    const plan=planBatch(root,manifest);
    if(plan.alreadyApplied)return plan.report;
    for(const [f,before] of plan.guards)requireThat((fs.existsSync(f)?sha(fs.readFileSync(f)):null)===before,'Concurrent edit: '+f);
    const backups=new Map(),written=[];
    try{
      for(const [f,content] of plan.writes){
        backups.set(f,fs.existsSync(f)?fs.readFileSync(f):null);
        replaceFile(f,content);written.push(f);
      }
      for(const id of plan.report.students)validateStudentPackage({root,studentId:id});
    }catch(error){
      const failures=[];
      for(const f of written.reverse()){
        try{const before=backups.get(f);if(before===null)fs.unlinkSync(f);else replaceFile(f,before);}
        catch(rollback){failures.push(f+': '+rollback.message);}
      }
      if(failures.length)throw Error(error.message+'; rollback failed: '+failures.join('; '));
      throw error;
    }
    return plan.report;
  }finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}

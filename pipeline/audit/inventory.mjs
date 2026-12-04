import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {validateStudentContractData,resolveStudentContractPath,discoverV2Students,isCalendarDate} from '../student/contract.mjs';
import {loadCompetencyCatalog,parseLessonRegistrySource} from '../student/publication-contract.mjs';

// Teacher-approved exclusions for historical coverage recovery; keep all cabinets intact.
export const EXCLUDED_CABINETS=new Set(['danil_kichuk','darya_savenkova','grisha_antipov','grisha_arkhipov','ivan_petrachenkov','kiril_zinoviev_physics','kristina','marina','xenia_klykova/chemistry']);
export const PROGRESS='pipeline/audit/progress.json';
export const json=value=>JSON.stringify(value,null,2)+'\n';
export const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
export const read=file=>fs.readFileSync(file,'utf8');
export const load=file=>JSON.parse(read(file));
export const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const key=(id,date)=>id+'/'+date;
export const outcomeKey=o=>[o.competencyId,o.evidenceAnchor,o.relation].join('#');
export const requireThat=(condition,message)=>{if(!condition)throw Error(message);};
export const studentIdOK=id=>typeof id==='string'&&/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(id);
export function readProgress(root){
  const value=load(path.join(root,PROGRESS));
  requireThat(value.version===1&&value.lessons&&value.batches,'Invalid audit progress ledger');
  return value;
}
export function localMaterial(base,ref){
  requireThat(typeof ref==='string'&&ref&&!/^[a-z][a-z0-9+.-]*:|^\/|\\/.test(ref),'Invalid material reference');
  const target=path.resolve(base,'site',ref.split(/[?#]/,1)[0]);
  requireThat(target.startsWith(base+path.sep),'Material outside student directory');
  return target;
}
export function studentContext(root,id){
  requireThat(studentIdOK(id),'Invalid student ID: '+id);
  const base=path.resolve(root,'students',id);
  const contractPath=path.join(base,'student-contract.json');
  const contract=validateStudentContractData(load(contractPath),{studentId:id});
  const resolve=p=>resolveStudentContractPath(root,id,p);
  const catalogPath=resolve(contract.competencies.catalog),registryPath=resolve(contract.lessons.registry);
  const catalog=loadCompetencyCatalog(catalogPath);
  const registrySource=read(registryPath),lessons=parseLessonRegistrySource(registrySource);
  const titles=new Map(catalog.data.groups.flatMap(g=>g.items.map(i=>[i.id,i.title||i.label||i.id])));
  return {id,base,contract,contractPath,catalogPath,catalog,catalogHash:sha(fs.readFileSync(catalogPath)),titles,registryPath,registrySource,lessons,metadataDir:resolve(contract.lessons.metadataDir),masteryPath:resolve(contract.competencies.mastery),ktpPath:resolve(contract.planning.state)};
}
export function lessonSnapshot(ctx,date){
  requireThat(isCalendarDate(date),'Invalid lesson date: '+date);
  const record=ctx.lessons.find(l=>l.date===date);
  requireThat(record,'Lesson missing in registry: '+key(ctx.id,date));
  const metadataPath=path.join(ctx.metadataDir,date+'.lesson.json');
  const metadataText=read(metadataPath),metadata=JSON.parse(metadataText);
  requireThat(metadata.date===date&&metadata.studentId===ctx.id,'Metadata identity mismatch');
  requireThat(metadata.materials?.tex&&metadata.materials?.html,'Missing TeX/HTML reference');
  const texPath=localMaterial(ctx.base,metadata.materials.tex),htmlPath=localMaterial(ctx.base,metadata.materials.html);
  const tex=read(texPath),html=read(htmlPath);
  return {record,metadata,metadataPath,texPath,htmlPath,tex,html,fingerprints:{metadata:sha(metadataText),tex:sha(tex),html:sha(html),catalog:ctx.catalogHash}};
}
export function anchorIds(html){
  return [...new Set([...html.replace(/<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>/gi,'').matchAll(/<[a-z][^>]*?\s+id\s*=\s*(["'])([A-Za-z][A-Za-z0-9_-]*)\1[^>]*>/gi)].map(m=>m[2]))];
}
const stop=new Set(['для','при','или','как','что','это','его','значение','задача','задачи','найти','решение','решать','определять','вычислять','понимать','использовать','формула','формулы','число','числа']);
const tokens=s=>[...new Set((s.toLowerCase().replaceAll('ё','е').match(/[а-яa-z0-9]{4,}/g)||[]).filter(t=>!stop.has(t)))];
function sectionText(html){
  return html.replace(/<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>|<svg\b[\s\S]*?<\/svg\s*>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
}
// Lexical hints are deliberately non-authoritative; a reviewer reads the source.
export function candidateHints(ctx,snapshot,limit=20){
  const existing=new Set(snapshot.metadata.outcomes.map(o=>o.competencyId));
  const text=(snapshot.tex+' '+sectionText(snapshot.html)).toLowerCase().replaceAll('ё','е');
  return [...ctx.titles].filter(([id])=>!existing.has(id)).map(([id,title])=>{
    const words=tokens(title),hits=words.filter(t=>text.includes(t.slice(0,Math.max(4,t.length-2)))).length;
    return {competencyId:id,title,score:words.length?hits/words.length:0};
  }).filter(x=>x.score>=0.5).sort((a,b)=>b.score-a.score||a.competencyId.localeCompare(b.competencyId)).slice(0,limit);
}
export function inventory(root,{students=[],limit=50,offset=0,includeReviewed=false,includeSources=false,newOnly=false}={}){
  const progress=readProgress(root),all=discoverV2Students(root),scope=(students.length?students:all).filter(id=>!EXCLUDED_CABINETS.has(id));
  requireThat(new Set(scope).size===scope.length,'Duplicate student filter');
  requireThat(Number.isInteger(limit)&&limit>=1&&limit<=200&&Number.isInteger(offset)&&offset>=0,'Invalid limit/offset');
  const rows=[],blocked=[],contexts=new Map(),catalogs={};
  for(const id of scope){
    if(!all.includes(id)){blocked.push({studentId:id,reason:'No top-level v2 contract'});continue;}
    try{
      const ctx=studentContext(root,id);contexts.set(id,ctx);
      for(const l of ctx.lessons){
        const row={studentId:id,date:l.date,title:l.title};
        try{
          const s=lessonSnapshot(ctx,l.date),p=progress.lessons[key(id,l.date)];
          const fresh=p?.status==='complete'&&same(p.fingerprints,s.fingerprints);
          const canonical=s.metadata.outcomes.length,legacy=s.metadata.legacyOutcomes?.length||0;
          const state=fresh?'complete':p?.status==='complete'?'stale':canonical===0?(legacy?'legacy-only':'empty'):p?.status==='historical-recovery'?'recovered':'needs-review';
          rows.push({...row,canonical,legacy,state,fingerprints:s.fingerprints});
        }catch(error){rows.push({...row,state:'blocked',reason:error.message});}
      }
    }catch(error){blocked.push({studentId:id,reason:error.message});}
  }
  // Report other real cabinets; do not assume top-level v2 applies to nested subjects.
  const outside=[];
  const studentsDir=path.join(root,'students');
  for(const e of fs.readdirSync(studentsDir,{withFileTypes:true}).filter(x=>x.isDirectory())){
    const base=path.join(studentsDir,e.name);
    if(!EXCLUDED_CABINETS.has(e.name)&&!all.includes(e.name)&&fs.existsSync(path.join(base,'site','index.html')))outside.push(e.name);
    for(const child of fs.readdirSync(base,{withFileTypes:true}).filter(x=>x.isDirectory()&&!x.name.startsWith('.'))){
      if(!EXCLUDED_CABINETS.has(e.name+'/'+child.name)&&(fs.existsSync(path.join(base,child.name,'site','index.html'))||fs.existsSync(path.join(base,child.name,'student-contract.json'))))outside.push(e.name+'/'+child.name);
    }
  }
  const rank={'empty':0,'legacy-only':1,'stale':2,'needs-review':3,'recovered':4,'complete':5};
  const queue=rows.filter(r=>r.state!=='blocked'&&(includeReviewed||r.state!=='complete')&&(!newOnly||!Object.hasOwn(progress.lessons,key(r.studentId,r.date)))).sort((a,b)=>(rank[a.state]-rank[b.state])||a.studentId.localeCompare(b.studentId)||b.date.localeCompare(a.date));
  const selected=queue.slice(offset,offset+limit);
  const pack=selected.map(row=>{
    const ctx=contexts.get(row.studentId),s=lessonSnapshot(ctx,row.date);
    catalogs[row.studentId]??=ctx.catalog.data.groups.map(g=>({id:g.id,name:g.name||g.title||g.id,items:g.items.map(i=>({id:i.id,title:ctx.titles.get(i.id)}))}));
    return {...row,metadata:s.metadata,anchors:anchorIds(s.html),candidateHints:candidateHints(ctx,s),
      ...(includeSources?{tex:s.tex,html:s.html}:{}),
      sourcePaths:{tex:path.relative(root,s.texPath).replaceAll('\\','/'),html:path.relative(root,s.htmlPath).replaceAll('\\','/')}};
  });
  const counts={};for(const r of rows)counts[r.state]=(counts[r.state]||0)+1;
  return {version:1,scope,excluded:[...EXCLUDED_CABINETS],counts,total:rows.length,queueSize:queue.length,offset,limit,blocked,outsideV2:outside,rows,pack:{version:1,catalogs,lessons:pack}};
}

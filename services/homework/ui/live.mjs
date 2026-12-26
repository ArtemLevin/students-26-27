import {deadline,requireEvidence} from './source.mjs';
import {isExternal,externalWork,externalMarker,externalName} from './external.mjs';
import {evidence} from './recovery.mjs';
import {operationalDay} from './analytics.mjs';
import {listedChecklist} from './enumerated.mjs';
import {identify,signature as taskKey} from './identity.mjs';
// The private dashboard uses immutable blob IDs from one tree. No GitHub token,
// executable repository code or aggregate teacher report is sent to GitHub.
const api='https://api.github.com/repos/ArtemLevin/students-26-27/git/';
const pathPattern=/^students\/([a-z0-9_]+)\/homework\/(\d{4}-\d\d-\d\d[\w-]*)\/(checklist-input|review-input|external-input|attempts\/[0-9]+)\.json$/;
function requireValue(ok){if(!ok)throw Error('invalid input');}
export function inputs(tree){
  requireValue(tree.truncated===false && tree.tree.length);
  const groups=new Map();
  for(const entry of tree.tree){
    const m=pathPattern.exec(entry.path);
    if(!m||entry.type!=='blob')continue;
    const [,student,name,key]=m,id=student+'/'+name;
    if(!groups.has(id))groups.set(id,{student,name,files:{}});
    groups.get(id).files[key]=entry.sha;
  }
  requireValue(groups.size);
  return groups;
}
export function signature(group){
  return JSON.stringify(Object.entries(group.files).sort());
}

// Cross-check every coordinate with the published plan before applying verdicts.
function worksheet({plan,blocks}){
  requireValue(['math','physics','chemistry'].includes(plan.subject)&&
    ['A','B','C'].includes(plan.mode)&&plan.days.length===blocks.length&&blocks.length);
  const days=new Map(plan.days.map(d=>[d.practiceDate,d]));
  const keys=new Set();
  requireValue(days.size===blocks.length);
  return blocks.flatMap(({tasks,practiceDate,dueAt})=>{
    const d=days.get(practiceDate);
    requireValue(d&&tasks.length&&[d.exercises,d.formulas].every(n=>Number.isSafeInteger(n)&&n>=0));
    days.delete(practiceDate);
    const parts=new Map(d.parts.map(p=>[p.stream+'/'+p.number,p.count]));
    requireValue(parts.size===d.parts.length&&tasks.length===d.exercises+d.formulas+
      d.parts.reduce((n,p)=>n+p.count-1,0));
    return tasks.map(({stream,number,part,statement,obligation})=>{
      const count=parts.get(stream+'/'+number);
      const key=JSON.stringify([practiceDate,stream,number,part]);
      requireValue(!keys.has(key)&&['exercise','formula'].includes(stream)&&
        Number.isSafeInteger(number)&&number>0&&number<=(stream==='exercise'?d.exercises:d.formulas)&&
        Number.isSafeInteger(part)&&(count?part>=1&&part<=count:part===0)&&
        typeof statement==='string'&&statement.trim());
      keys.add(key);
      return {stream,number,part,statement,required:obligation==='required',
        practiceDate:practiceDate??null,dueAt:deadline(dueAt),status:'UNKNOWN'};
    });
  });
}
export function assemble(group,docs,previous,match){
  const {student,name}=group, input=docs['checklist-input'];
  if(isExternal(name)){
    try{return externalWork(student,name,docs);}
    catch{
      return {student,name,external:true,items:[],issue:'Проверьте внешнюю работу и её попытки'};
    }
  }
  const w={student,name,display:previous?.display||student,items:[]};
  let attempt=0;
  try{
    requireValue(!docs['external-input']);
    w.items=worksheet(input);
    w.subject=input.plan.subject;
    const total=Object.keys(group.files).length;
    requireValue(total<=1000);
    for(let n=1;n<total;n++){
      attempt=n;
      const sheet=docs[n===1?'review-input':'attempts/'+n];
      requireValue(sheet.format==='haos-unbound-1'&&sheet.rows.length===w.items.length);
      requireEvidence(sheet);
      const rows=worksheet(input);
      match(input,null,rows,sheet);
      if(n===1){
        w.items=rows;w.review=true;
        w.locators=[...new Set(sheet.rows.filter(r=>typeof r.locator==='string')
          .map(r=>'students/'+student+'/'+r.locator.split(' · ')[0]))];
      }
      else (w.history??=[]).push(rows.map(({status,answer,solution,cause})=>({status,answer,solution,cause})));
    }
    if(previous?.subject===w.subject&&previous.name===name)w.items.forEach((v,i)=>{
      const old=previous.items[i];
      if(old?.statement===v.statement&&old.competency)v.competency=old.competency;
    });
  }catch{
    w.issue=attempt?'Проверьте попытку № '+attempt+'. Учтены только проверенные данные.':
      'Проверьте JSON чек-листа';
    // Only the verified prefix of this tree can contribute. Retain the
    // old result separately for inspection, never as the current score.
    if(previous&&previous.review&&previous.subject===w.subject&&
       taskKey(previous.items)===taskKey(w.items)){
      w.previousResult={items:previous.items,history:previous.history};
      w.issue+=' Предыдущая версия доступна отдельно.';
    }
  }
  return w;
}
async function request(path){
  const r=await fetch(api+path,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
    signal:AbortSignal.timeout(25000)});
  if(!r.ok)throw Error('GitHub '+r.status);
  return r.json();
}
export async function blob(sha){
  requireValue(/^[0-9a-f]{40}$/.test(sha));
  const result=await request('blobs/'+sha);
  requireValue(result.sha===sha&&result.encoding==='base64'&&result.size<=4200000);
  return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(result.content),c=>c.charCodeAt(0)));
}
// These inputs are resolved only by a full build. Store their immutable
// blob IDs (no names or documents) to distinguish synced data from a stale UI.
export function buildInputs(tree){
  return tree.filter(({type,path})=>type==='blob'&&
    (/^students\/[a-z0-9_]+\/(?:student-contract\.json|site\/data\/(?:competency-catalog\.json|lessons\/[^/]+\.lesson\.json))$/.test(path)||
     /^services\/homework\/(?:ui\/|portable\/|build-live\.mjs|heatmap\.mjs|folders\.mjs|operations\.mjs)/.test(path)))
    .sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0).map(e=>e.sha);
}
export async function update(old,match,read=blob,tree=null,parsers=null){
  tree??=await request('trees/main?recursive=1');
  if(tree.sha&&tree.sha===old.revision&&tree.truncated===false)return {...old};
  const groups=inputs(tree);
  const previous=new Map(old.works.map(w=>[w.student+'/'+w.name,w]));
  const names=new Map(old.works.map(w=>[w.student,w.display]));
  const versions={},works=[];
  for(const [id,g] of groups){
    versions[id]=signature(g);
    if(previous.has(id)&&versions[id]===old.versions[id]){works.push(previous.get(id));continue;}
    const docs={};
    for(const [key,sha] of Object.entries(g.files)){
      // Transport failures abort this sync. Malformed files affect one work only.
      const raw=await read(sha);
      try{docs[key]=JSON.parse(raw);}catch{docs[key]=null;}
    }
    const w=assemble(g,docs,previous.get(id),match);
    w.display=names.get(g.student)||g.student;
    works.push(w);
  }
  works.sort((a,b)=>b.name.localeCompare(a.name)||a.student.localeCompare(b.student));
  const materials=parsers?await audit(tree,old,versions,read,parsers,works):old.materials;
  return {versions,works,materials,revision:tree.sha,buildInputs:buildInputs(tree.tree)};
}

// Preserve the source audit alongside the calculated statistics. A new review
// is linked only when its embedded input matches the registered JSON.
const stable=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?
  Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export async function audit(tree,old,versions,read,{describe,sourceDate,parseMarker,now=Date.now()},works=[]){
  const files=new Map(),index=new Map();
  for(const entry of tree.tree){
    if(entry.type!=='blob')continue;
    index.set(entry.path,entry.sha);
    const f=describe(entry.path),date=f&&sourceDate(f.stem);
    if(date&&operationalDay(date,now)&&(f.ext==='tex'||!files.has(f.key)))
      files.set(f.key,{...f,date,sha:entry.sha});
  }
  const materials=[];
  for(const f of files.values()){
    const path=f.path.slice(9);
    const prior=old.materials.find(x=>x.path===path&&x.sha===f.sha);
    const id=f.student+'/'+prior?.lesson;
    // A locator in another review can add, remove or disambiguate a link.
    const own=map=>JSON.stringify(Object.entries(map).filter(([key])=>key.startsWith(f.student+'/')).sort());
    const legacy=prior?.state==='manual'||prior?.state==='unbound';
    if(legacy&&own(old.versions)===own(versions)){materials.push(prior);continue;}
    // An unrelated retry cannot invalidate a previously verified checklist.
    const sameChecklist=prior?.kind==='checklist'&&versions[id]&&old.versions[id]&&
      Object.fromEntries(JSON.parse(versions[id]))['checklist-input']===
      Object.fromEntries(JSON.parse(old.versions[id]))['checklist-input'];
    if(prior&&!legacy&&!prior.auto&&!['missing-checklist','ambiguous-checklist','pending','unbound'].includes(prior.state)&&(!prior.lesson||sameChecklist||versions[id]===old.versions[id])){
      materials.push(prior);continue;
    }
    const row={student:f.student,date:f.date,path,kind:f.kind,sha:f.sha,state:'pending'};
    materials.push(row);
    if(f.ext!=='tex')continue;
    const text=await read(f.sha);
    let meta;
    try{meta=parseMarker(text);}catch{row.state='invalid';continue;}
    if(!meta&&f.kind==='checklist'){
      try{
        const input=listedChecklist(text);
        if(input)meta={type:'checklist',assignmentId:f.student+'/'+f.date,input};
      }catch{row.state='invalid';continue;}
    }
    if(!meta){
      // A file name alone does not establish a match for legacy documents.
      row.state=f.kind==='review'?'unbound':'pending';
      if(f.kind==='review'){
        const body=text.split('\\begin{document}')[1]?.split('\\end{document}')[0]??text;
        const entries=works.filter(w=>w.student===f.student&&!w.external&&!w.issue)
          .map(w=>({lesson:w.name,tasks:w.items,subject:w.subject}));
        Object.assign(row,evidence(body,entries,f));
      }
      const matches=works.filter(w=>w.student===f.student&&!w.external&&!w.issue&&w.review&&
        w.locators?.includes(f.path));
      if(matches.length===1)Object.assign(row,{state:'manual',lesson:matches[0].name,subject:matches[0].subject});
      continue;
    }
    if(f.kind==='review'){
      try{requireEvidence(meta.input);}catch{row.state='invalid';continue;}
    }
    if(meta.format==='haos-material-3'){
      let parsed;
      try{parsed=externalMarker(f,meta);}catch{row.state='invalid';continue;}
      const lesson=externalName(parsed.value);
      Object.assign(row,{external:true,lesson,subject:parsed.value.subject,attempt:parsed.attempt});
      const work=works.find(w=>w.student===f.student&&w.name===lesson);
      if(work?.issue){row.state='conflict';continue;}
      const sha=index.get(parsed.path);
      if(sha){
        const raw=await read(sha);
        try{row.state=stable(JSON.parse(raw))===stable(parsed.value)?'linked':'conflict';}
        catch{row.state='invalid';}
      }
      continue;
    }
    const [student,lesson,...extra]=String(meta.assignmentId).split('/');
    if(isExternal(lesson)){row.state='invalid';continue;}
    if(student!==f.student||meta.type!==f.kind||extra.length||!lesson){row.state='invalid';continue;}
    if(lesson==='auto'){
      row.auto=true;
      if(f.kind!=='review'||meta.format!=='haos-material-2'){row.state='invalid';continue;}
      try{
        const entries=works.filter(w=>w.student===student&&!w.external&&w.items.length)
          .map(w=>({lesson:w.name,subject:w.subject,key:taskKey(w.items)}));
        row.lesson=identify(meta.input.rows,meta.subject,entries).lesson;
      }catch(e){
        row.state=['ambiguous-checklist','missing-checklist'].includes(e.message)?e.message:'invalid';
        continue;
      }
    }else row.lesson=lesson;
    const work=works.find(w=>w.student===student&&w.name===row.lesson);
    if(work?.issue||(work&&meta.subject&&meta.subject!==work.subject)){row.state='conflict';continue;}
    row.subject=work?.subject;
    if(f.kind==='review'){
      row.attempt=meta.attempt??1;
      if(!work){row.state='missing-checklist';continue;}
      if(meta.input?.rows?.length!==work.items.length){row.state='count';continue;}
    }
    const key=f.kind==='review'?(meta.attempt>1?'attempts/'+meta.attempt:'review-input'):'checklist-input';
    const sha=index.get('students/'+student+'/homework/'+row.lesson+'/'+key+'.json');
    if(sha){
      const raw=await read(sha);
      try{
        const saved=JSON.parse(raw);
        row.state=stable(saved)===stable(meta.input)?'linked':'conflict';
        if(row.state==='conflict'&&f.kind==='checklist'){
          const size=x=>x.blocks.reduce((n,b)=>n+b.tasks.length,0);
          if(size(saved)!==size(meta.input))row.state='count';
        }
      }
      catch{row.state='invalid';}
    }
  }
  return materials;
}

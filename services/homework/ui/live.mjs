// The private dashboard uses immutable blob IDs from one tree. No GitHub token,
// executable repository code or aggregate teacher report is sent to GitHub.
const api='https://api.github.com/repos/ArtemLevin/students-26-27/git/';
const pathPattern=/^students\/([a-z0-9_]+)\/homework\/(\d{4}-\d\d-\d\d[\w-]*)\/(checklist-input|review-input|attempts\/[0-9]+)\.json$/;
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
  return blocks.flatMap(({tasks,practiceDate})=>{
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
        practiceDate:practiceDate??null,dueAt:null,status:'UNKNOWN'};
    });
  });
}
export function assemble(group,docs,previous,match){
  const {student,name}=group, input=docs['checklist-input'];
  const w={student,name,display:previous?.display||student,items:[]};
  try{
    w.items=worksheet(input);
    w.subject=input.plan.subject;
    const total=Object.keys(group.files).length;
    requireValue(total<=1000);
    for(let n=1;n<total;n++){
      const sheet=docs[n===1?'review-input':'attempts/'+n];
      requireValue(sheet.format==='haos-unbound-1'&&(n===1||sheet.rows.length===w.items.length));
      const rows=worksheet(input);
      match(input,null,rows,sheet);
      if(n===1){w.items=rows;w.review=true;}
      else (w.history??=[]).push(rows.map(({status,answer,solution,cause})=>({status,answer,solution,cause})));
    }
    if(previous?.subject===w.subject&&previous.name===name)w.items.forEach((v,i)=>{
      const old=previous.items[i];
      if(old?.statement===v.statement&&old.competency)v.competency=old.competency;
    });
  }catch{
    w.issue='Проверьте состав работы, привязку и порядок попыток';
    w.items=[];delete w.review;delete w.history;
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
    for(const [key,sha] of Object.entries(g.files))docs[key]=JSON.parse(await read(sha));
    const w=assemble(g,docs,previous.get(id),match);
    w.display=names.get(g.student)||g.student;
    works.push(w);
  }
  works.sort((a,b)=>b.name.localeCompare(a.name)||a.student.localeCompare(b.student));
  const materials=parsers?await audit(tree,old,versions,read,parsers):old.materials;
  return {versions,works,materials,revision:tree.sha};
}

// Preserve the source audit alongside the calculated statistics. A new review
// is linked only when its embedded input matches the registered JSON.
export async function audit(tree,old,versions,read,{describe,sourceDate,parseMarker,now=Date.now()}){
  const files=new Map(),index=new Map();
  const today=new Date(now+3*3600000).toISOString().slice(0,10);
  for(const entry of tree.tree){
    if(entry.type!=='blob')continue;
    index.set(entry.path,entry.sha);
    const f=describe(entry.path),date=f&&sourceDate(f.stem);
    if(date&&date>='2026-12-13'&&date<=today&&(f.ext==='tex'||!files.has(f.key)))
      files.set(f.key,{...f,date,sha:entry.sha});
  }
  const materials=[];
  for(const f of files.values()){
    const path=f.path.slice(9);
    const prior=old.materials.find(x=>x.path===path&&x.sha===f.sha);
    const id=f.student+'/'+prior?.lesson;
    // An unrelated retry cannot invalidate a previously verified checklist.
    const sameChecklist=prior?.kind==='checklist'&&versions[id]&&old.versions[id]&&
      Object.fromEntries(JSON.parse(versions[id]))['checklist-input']===
      Object.fromEntries(JSON.parse(old.versions[id]))['checklist-input'];
    if(prior&&prior.state!=='pending'&&(!prior.lesson||sameChecklist||versions[id]===old.versions[id])){
      materials.push(prior);continue;
    }
    const row={student:f.student,date:f.date,path,kind:f.kind,sha:f.sha,state:'pending'};
    materials.push(row);
    if(f.ext!=='tex')continue;
    const text=await read(f.sha);
    let meta;
    try{meta=parseMarker(text);}catch{row.state='invalid';continue;}
    if(!meta){
      // A file name alone does not establish a match for legacy documents.
      row.state=f.kind==='review'?'unbound':'pending';
      if(prior?.state==='manual'&&index.has('students/'+f.student+'/homework/'+prior.lesson+'/review-input.json'))
        Object.assign(row,prior);
      continue;
    }
    const [student,lesson,...extra]=String(meta.assignmentId).split('/');
    if(student!==f.student||meta.type!==f.kind||extra.length||!lesson){row.state='invalid';continue;}
    if(lesson==='auto'){row.state='unbound';continue;}
    row.lesson=lesson;
    const key=f.kind==='review'?(meta.attempt>1?'attempts/'+meta.attempt:'review-input'):'checklist-input';
    const sha=index.get('students/'+student+'/homework/'+lesson+'/'+key+'.json');
    if(sha){
      const stable=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?
        Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
      row.state=stable(JSON.parse(await read(sha)))===stable(meta.input)?'linked':'conflict';
    }
  }
  return materials;
}

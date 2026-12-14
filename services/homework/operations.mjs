import {evidence} from './ui/recovery.mjs';
// Only inspect dated teaching materials from the operating period. Do not copy
// source text, notes or photographs into the dashboard or write archive files.
import {lstatSync,readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {describe,decode,verifiedReview} from './materials.mjs';
import {resolveReview,sources} from './review-links.mjs';
import {readFolders} from './folders.mjs';
import {operationalDay} from './ui/analytics.mjs';

export function sourceDate(stem){
  const local=/(?:^|[^0-9])(\d\d)\.(\d\d)\.(20\d\d|\d\d)(?!\d)/.exec(stem);
  const iso=/(?:^|[^0-9])(20\d\d-\d\d-\d\d)(?!\d)/.exec(stem);
  const date=local?'20'+local[3].slice(-2)+'-'+local[2]+'-'+local[1]:iso?.[1];
  if(date&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date)return date;
}
function json(root,path){
  let current=root;
  for(const part of path.split('/').slice(1)){
    if(!/^[a-zA-Z0-9_.-]+$/.test(part)||part==='..'||part==='.')throw Error('path');
    current=join(current,part);
    const stat=lstatSync(current,{throwIfNoEntry:false});
    if(!stat)return;
    if(stat.isSymbolicLink()||stat.size>4000000)throw Error('file');
  }
  return JSON.parse(readFileSync(current,'utf8'));
}
function collect(root,student){
  const files=[];
  function walk(dir,depth){
    if(depth>6)return;
    const path=join(root,dir);
    if(!lstatSync(path,{throwIfNoEntry:false})?.isDirectory())return;
    for(const entry of readdirSync(path,{withFileTypes:true})){
      const rel=dir+'/'+entry.name;
      if(entry.isDirectory()&&/^[\w-]+$/.test(entry.name))walk(rel,depth+1);
      if(!entry.isFile())continue;
      const f=describe('students/'+rel);
      const day=f&&sourceDate(f.stem);
      if(day&&operationalDay(day))files.push({...f,day,rel});
    }
  }
  for(const base of [student,student+'/chemistry']){
    if(!lstatSync(join(root,base),{throwIfNoEntry:false})?.isDirectory())continue;
    for(const dir of ['tex_docs','tex_doсs','review_docs','pdf_docs'])walk(base+'/'+dir,0);
  }
  const tex=new Set(files.filter(f=>f.ext==='tex').map(f=>f.key));
  return files.filter(f=>f.ext==='tex'||!tex.has(f.key));
}
function inspect(root,file,entries,links){
  const path=join(root,file.rel);
  if(lstatSync(path).size>25000000)throw Error('size');
  let data=decode(file,readFileSync(path));
  if(data.historical!==undefined){
    const refs=links.get(file.path);
    if(refs?.size===1)return {state:'manual',lesson:[...refs][0]};
    return {state:'unbound',...evidence(data.historical,entries,{chemistry:file.chemistry,date:file.day})};
  }
  const auto=data.automatic;
  if(auto)data=resolveReview(file,data,entries);
  const lesson=data.path.split('/')[3];
  const target=json(root,data.path);
  const checklist=data.checklist&&json(root,data.checklist);
  if(data.checklist&&!checklist)return {state:'missing-checklist',lesson};
  if(data.subject&&data.subject!==checklist.plan.subject)return {state:'conflict',lesson};
  if(data.checklist&&Array.isArray(data.sheet?.rows)&&
     data.sheet.rows.length!==checklist.blocks.reduce((n,b)=>n+b.tasks.length,0))
    return {state:'count',lesson,attempt:data.attempt};
  if(!data.external&&!data.checklist&&target){
    const size=x=>x.blocks.reduce((n,b)=>n+b.tasks.length,0);
    if(size(target)!==size(data.value))return {state:'count',lesson};
  }
  const value=data.checklist?verifiedReview(data.sheet,checklist):data.value;
  return {state:!target?'pending':isDeepStrictEqual(target,value)?'linked':'conflict',lesson,
    ...(file.kind==='review'&&{attempt:data.attempt}),...(auto&&{auto:true}),subject:data.external?value.subject:(checklist??value).plan.subject,...(data.external&&{external:true})};
}
export function operations(root){
  const works=readFolders(root),materials=[];
  for(const dir of readdirSync(root,{withFileTypes:true})){
    const student=dir.name;
    if(!dir.isDirectory()||!/^[a-z0-9_]+$/.test(student))continue;
    try{
      const files=collect(root,student);
      if(!files.length)continue;
      const own=works.filter(w=>w.student===student&&!w.issue&&!w.external);
      const read=p=>json(root,p);
      const keys=own.map(w=>'students/'+student+'/homework/'+w.name+'/checklist-input.json');
      const entries=sources(student,keys,read),links=new Map();
      for(const w of own.filter(w=>w.review)){
        const review=read('students/'+student+'/homework/'+w.name+'/review-input.json');
        for(const row of review.rows){
          if(typeof row.locator!=='string')continue;
          const path='students/'+student+'/'+row.locator.split(' · ')[0];
          if(!links.has(path))links.set(path,new Set());
          links.get(path).add(w.name);
        }
      }
      for(const file of files){
        let result;
        try{result=inspect(root,file,entries,links);}
        catch(e){result={state:['missing-checklist','ambiguous-checklist','count'].includes(e.message)?e.message:'invalid'};}
        materials.push({student,date:file.day,kind:file.kind,path:file.rel,...result,
          subject:result.subject??own.find(w=>w.name===result.lesson)?.subject});
      }
    }catch{materials.push({student,state:'invalid',path:student});}
  }
  return {works,materials};
}

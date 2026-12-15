import {externalName,externalPath,externalWork} from './ui/external.mjs';
import {sources,resolveReview} from './review-links.mjs';
import {execFileSync} from 'node:child_process';
import {sourceDate} from './operations.mjs';
import {evidence} from './ui/recovery.mjs';
import {lstatSync,readFileSync,writeFileSync,mkdirSync,appendFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {check,describe,decode,verifiedReview} from './materials.mjs';

function safe(path){
  let current='';
  for(const name of path.split('/')){
    current=current?current+'/'+name:name;
    const stat=lstatSync(current,{throwIfNoEntry:false});
    check(!stat?.isSymbolicLink(),'link');
    if(!stat)break;
  }
}
function read(path){
  safe(path);
  return lstatSync(path,{throwIfNoEntry:false})?JSON.parse(readFileSync(path,'utf8')):undefined;
}
function create(path,value){
  safe(path);
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
}

function list(student){
  return git('ls-files','-z','--','students/'+student+'/homework/*/checklist-input.json').toString().split('\0').filter(Boolean);
}
function priorReviews(student){
  return git('ls-tree','-rz','--name-only','HEAD','--','students/'+student+'/review_docs/',
    'students/'+student+'/chemistry/review_docs/').toString().split('\0').filter(Boolean);
}
export function ingest(paths,load,store={read,create,list,priorReviews}){
  const files=paths.map(describe).filter(Boolean);
  const tex=new Set(files.filter(f=>f.ext==='tex').map(f=>f.key));
  const pending=new Map(),blocked=new Set(),created=[],queue=[],unchanged=[];
  function defer(file,e){
    const reason=/^[a-z-]+$/.test(e.message)?e.message:'invalid-input';
    queue.push({source:file.path,reason});
  }
  const waiting=[],index=new Map();
  function add(file,data){
    const group=pending.get(data.path)??[];
    group.push({file,data});
    pending.set(data.path,group);
  }
  for(const file of files){
    if(file.ext==='pdf' && tex.has(file.key))continue;
    try{
      const data=decode(file,load(file.path));
      if(data.automatic||data.historical!==undefined)waiting.push({file,data});
      else add(file,data);
    }catch(e){defer(file,e);}
  }
  // Retry only marked v2 reviews when a previously absent checklist arrives.
  // Never replay unrelated historical reports or overwrite an existing attempt.
  const fresh=new Map();
  if(store.priorReviews)for(const [path,group] of pending){
    const {file,data}=group[0];
    if(data.external||!data.value||store.read(path)!==undefined)continue;
    if(!fresh.has(file.student))fresh.set(file.student,new Set());
    fresh.get(file.student).add(path);
  }
  for(const [student,newPaths] of fresh){
    for(const path of store.priorReviews(student)){
      const file=describe(path);
      if(!file||file.ext!=='tex'||file.kind!=='review'||file.student!==student||paths.includes(path))continue;
      try{
        const bytes=load(path);
        if(!bytes.includes('haos-material-2'))continue;
        const data=decode(file,bytes);
        if(data.automatic)waiting.push({file,data,newPaths});
        else if(data.subject&&newPaths.has(data.checklist))add(file,data);
      }catch{/* Unrelated invalid archives remain available to the audit command. */}
    }
  }
  // Include checklists in the same push, before resolving any review.
  for(const {file,data,newPaths} of waiting){
    try{
      if(!index.has(file.student)){
        const keys=new Set(store.list?.(file.student)??[]);
        for(const [path,group] of pending){
          if(group[0].data.external||!group[0].data.value||group[0].file.student!==file.student)continue;
          const previous=store.read(path);
          check(group.every(g=>isDeepStrictEqual(g.data.value,group[0].data.value))&&
            (!previous||isDeepStrictEqual(previous,group[0].data.value)),'checklist-conflict');
          keys.add(path);
        }
        index.set(file.student,sources(file.student,keys,path=>pending.get(path)?.[0].data.value??store.read(path)));
      }
      const entries=index.get(file.student);
      if(data.automatic){
        if(newPaths){
          const freshEntries=entries.filter(e=>newPaths.has(e.path));
          try{resolveReview(file,data,freshEntries);}catch(e){if(e.message==='missing-checklist')continue;throw e;}
        }
        add(file,resolveReview(file,data,entries));
      }
      else queue.push({source:file.path,reason:'review-needs-source',...evidence(data.historical,entries,{chemistry:file.chemistry,date:sourceDate(file.stem)})});
    }catch(e){defer(file,e);}
  }
  // A retry can arrive before its predecessor, even in separate workflow
  // runs. Only reconsider numbered TeX for the same student and assignment.
  const triggered=new Map();
  function trigger(path){
    const m=/^students\/([a-z0-9_]+)\/homework\/([^/]+)\/(?:review-input|external-input|attempts\/(\d+))\.json$/.exec(path);
    if(!m)return;
    const [,student,name,n]=m;
    if(!triggered.has(student))triggered.set(student,new Map());
    const lessons=triggered.get(student);
    lessons.set(name,Math.min(lessons.get(name)??Infinity,Number(n||1)));
  }
  if(store.priorReviews){
    for(const path of [...paths,...pending.keys()])trigger(path);
    for(const [student,lessons] of triggered){
      for(const path of store.priorReviews(student)){
        const file=describe(path);
        if(!file||file.student!==student||file.kind!=='review'||file.ext!=='tex'||
           !/-attempt-\d+$/i.test(file.stem)||paths.includes(path))continue;
        try{
          let data=decode(file,load(path));
          if(data.automatic){
            if(!index.has(student))index.set(student,sources(student,store.list(student),store.read));
            data=resolveReview(file,data,index.get(student));
          }
          if(!data.path||!(lessons.get(data.path.split('/')[3])<data.attempt))continue;
          if(!pending.get(data.path)?.some(g=>g.file.path===path))add(file,data);
        }catch{/* Unrelated invalid or ambiguous markers remain in source control. */}
      }
    }
  }
  // All checklists precede their reviews, regardless of Git diff order.
  const groups=[...pending.values()].sort(([a],[b])=>
    Number(!!a.data.sheet)-Number(!!b.data.sheet)||a.data.attempt-b.data.attempt);
  for(const group of groups){
    const {data}=group[0];
    const {path,checklist,attempt}=data;
    try{
      check(group.every(g=>isDeepStrictEqual(g.data,data)),'competing-files');
      if(data.external){
        const docs={};
        for(let n=1;n<=attempt;n++){
          const previous=externalPath(data.value,n);
          check(!blocked.has(previous),'missing-attempt');
          docs[n===1?'external-input':'attempts/'+n]=n===attempt?data.value:store.read(previous);
        }
        externalWork(data.value.student,externalName(data.value),docs);
      }
      if(checklist){
        check(!blocked.has(checklist),'checklist-conflict');
        if(data.subject)check(store.read(checklist)?.plan.subject===data.subject,'subject');
        if(attempt>1){
          const previous=path.replace(/attempts\/\d+\.json$/,attempt===2?'review-input.json':'attempts/'+(attempt-1)+'.json');
          check(!blocked.has(previous)&&store.read(previous),'missing-attempt');
        }
      }
      const value=checklist?verifiedReview(data.sheet,store.read(checklist)):data.value;
      const existing=store.read(path);
      if(existing!==undefined){
        check(isDeepStrictEqual(existing,value),'version-conflict');
        unchanged.push(path);
      }else{
        store.create(path,value);
        created.push(path);
      }
    }catch(e){
      blocked.add(path);
      for(const {file} of group)defer(file,e);
    }
  }
  return {created,unchanged,queue};
}

const git=(...args)=>execFileSync('git',args,{maxBuffer:26000000});
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const {BEFORE,SOURCE,GITHUB_STEP_SUMMARY}=process.env;
  if(!SOURCE)check(/^[0-9a-f]{40}$/.test(BEFORE),'base');
  // A retry can check out a newer main. Keep the event range fixed so
  // unrelated uploads are still handled by their own import jobs.
  const eventHead=process.env.GITHUB_SHA||'HEAD';
  if(eventHead!=='HEAD')check(/^[0-9a-f]{40}$/.test(eventHead),'event head');
  const paths=SOURCE?[SOURCE]:git('diff','--name-only','--no-renames','--diff-filter=AM','-z',BEFORE,eventHead,'--','students').toString().split('\0');
  if(SOURCE)check(describe(SOURCE),'source');
  const result=ingest(paths,p=>{
    check(/^100(644|755) blob /.test(git('ls-tree','HEAD','--',':(literal)'+p).toString()),'source');
    return git('show','HEAD:'+p);
  });
  const title='HAOS · создано '+result.created.length+' · уже было '+result.unchanged.length+' · проверить '+result.queue.length;
  console.log(title);
  if(GITHUB_STEP_SUMMARY)appendFileSync(GITHUB_STEP_SUMMARY,title+'\n\n'+result.queue.map(q=>'    '+JSON.stringify(q)).join('\n')+'\n');
  if(result.queue.length)console.log('::warning::HAOS: see job summary for unresolved materials');
  for(const path of result.created)git('add','--sparse','-f','--',path);
}

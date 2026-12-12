import {execFileSync} from 'node:child_process';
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

export function ingest(paths,load,store={read,create}){
  const files=paths.map(describe).filter(Boolean);
  const tex=new Set(files.filter(f=>f.ext==='tex').map(f=>f.key));
  const pending=new Map(),blocked=new Set(),created=[],queue=[],unchanged=[];
  function defer(file,e){
    const reason=/^[a-z-]+$/.test(e.message)?e.message:'invalid-input';
    queue.push({source:file.path,reason});
  }
  for(const file of files){
    if(file.ext==='pdf' && tex.has(file.key))continue;
    try{
      const data=decode(file,load(file.path));
      const group=pending.get(data.path)??[];
      group.push({file,data});
      pending.set(data.path,group);
    }catch(e){defer(file,e);}
  }
  // All checklists precede their reviews, regardless of Git diff order.
  const groups=[...pending.values()].sort(([a],[b])=>
    Number(!!a.data.sheet)-Number(!!b.data.sheet)||a.data.attempt-b.data.attempt);
  for(const group of groups){
    const {data}=group[0];
    const {path,checklist,attempt}=data;
    try{
      check(group.every(g=>isDeepStrictEqual(g.data,data)),'competing-files');
      if(checklist){
        check(!blocked.has(checklist),'checklist-conflict');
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
  const paths=SOURCE?[SOURCE]:git('diff','--name-only','--no-renames','--diff-filter=AM','-z',BEFORE,'HEAD','--','students').toString().split('\0');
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

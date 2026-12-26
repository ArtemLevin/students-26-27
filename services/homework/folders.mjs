import {match as matchRows} from './ui/verdicts.mjs';
import {externalWork,isExternal} from './ui/external.mjs';
import {lessonIndex} from './heatmap.mjs';
import {canonicalCode} from '../../shared/homework/taxonomy.mjs';
import {lstatSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {checklistStructure} from './registration.mjs';
import {toDraft} from './prompt.mjs';

function check(value){if(!value) throw Error('Invalid homework input');}

function read(path){
  const stat=lstatSync(path);
  check(stat.isFile() && stat.size<=4*1024*1024);
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(path)));
}

// Missing private keys and obligations are common in ChatGPT drafts. Fill only a
// transient validation copy. Never expose these placeholders or infer obligations.
export function structure(input){
  const copy=structuredClone(input);
  copy.plan.studentKey??=randomUUID();
  copy.plan.checklistId??=randomUUID();
  copy.teacherKey??=randomUUID();
  copy.timezone??='UTC';
  for(const block of copy.blocks) for(const task of block.tasks){
    if(task.obligation===null) task.obligation='optional';
  }
  return checklistStructure(copy,1).snapshots;
}

export function match(input,pack,items,sheet){
  return matchRows(input,pack,items,sheet,{canonicalCode,toDraft});
}

function inspect(path,work){
  const files=readdirSync(path);
  const input=read(join(path,'checklist-input.json'));
  const pack=structure(input);
  const items=pack.flatMap(({manifest:m},b)=>m.leaves.map((leaf,i)=>({
    required:input.blocks[b].tasks[i].obligation==='required',
    dueAt:input.blocks[b].dueAt??null,
    ...leaf,practiceDate:m.practiceDate??null,status:'UNKNOWN'
  })));
  work.subject=input.plan.subject;
  work.items=items;
  const reviews=files.filter(name=>/^review-input.*\.json$/i.test(name));
  if(reviews.length){
    try{
      check(reviews.length===1 && reviews[0]==='review-input.json');
      match(input,pack,items,read(join(path,reviews[0])));
      work.review=true;
      if(files.includes('attempts')){
        const folder=join(path,'attempts');
        check(lstatSync(folder).isDirectory());
        const names=readdirSync(folder);
        check(names.length<=998);
        const history=[];
        for(let n=2;n<=names.length+1;n++){
          const next=items.map(({status,answer,solution,cause,...item})=>({...item,status:'UNKNOWN'}));
          const sheet=read(join(folder,n+'.json'));
          check(sheet.rows.length===items.length && sheet.format==='haos-unbound-1');
          match(input,pack,next,sheet);
          history.push(next.map(({status,answer,solution,cause})=>({status,answer,solution,cause})));
          work.history=history;
        }
      }
    }catch{work.issue='Проверьте версию, состав и привязку ревью';}
  }
  if(!reviews.length && files.includes('attempts'))work.issue='Нет первой попытки';
  for(const item of items) delete item.itemId;
  return input.plan.checklistId;
}

export function readFolders(root){
  check(lstatSync(root).isDirectory());
  const works=[],seen=new Map();
  for(const student of readdirSync(root,{withFileTypes:true})){
    if(!student.isDirectory() || !/^[\w-]+$/.test(student.name)) continue;
    const home=join(root,student.name,'homework');
    try{
      if(!lstatSync(home,{throwIfNoEntry:false})) continue;
      check(lstatSync(home).isDirectory());
      let display=student.name;
      try{
        const profile=read(join(root,student.name,'student-contract.json'));
        if(profile.studentId===student.name && typeof profile.studentName==='string' && profile.studentName.trim())
          display=profile.studentName.trim();
      }catch{/* Standalone archives can lack the optional student profile. */}
      const linkLesson=lessonIndex(join(root,student.name),student.name,read);
      for(const folder of readdirSync(home,{withFileTypes:true})){
        if(!folder.isDirectory() && !folder.name.endsWith('.json')) continue;
        const work={student:student.name,display,name:folder.name,items:[]};
        works.push(work);
        try{
          check(folder.isDirectory());
          const path=join(home,folder.name);
          if(isExternal(folder.name)){
            work.external=true;
            const files=readdirSync(path);
            check(files.every(n=>n==='external-input.json'||n==='attempts'));
            const docs={'external-input':read(join(path,'external-input.json'))};
            if(files.includes('attempts')){
              const dir=join(path,'attempts');
              check(lstatSync(dir).isDirectory());
              for(const file of readdirSync(dir)){
                check(/^[1-9]\d{0,2}\.json$/.test(file));
                docs['attempts/'+file.slice(0,-5)]=read(join(dir,file));
              }
            }
            Object.assign(work,externalWork(work.student,work.name,docs));
            continue;
          }
          check(readdirSync(path).filter(x=>/^checklist-input.*\.json$/i.test(x)).length===1);
          const id=inspect(path,work);
          linkLesson?.(work);
          if(id && seen.has(id)){
            for(const w of [work,seen.get(id)]) Object.assign(w,{issue:'Повтор идентификатора чек-листа',items:[],review:false});
          }else if(id) seen.set(id,work);
        }catch{work.issue=work.external?'Проверьте внешнюю работу и её попытки':'Нужна папка работы с одним корректным checklist-input.json';}
      }
    }catch{works.push({student:student.name,name:'homework',items:[],issue:'Нет доступа к папке'});}
  }
  return works.sort((a,b)=>b.name.localeCompare(a.name)||a.student.localeCompare(b.student));
}

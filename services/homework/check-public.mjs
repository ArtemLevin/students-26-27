import {execFileSync} from 'node:child_process';
import {readFileSync,lstatSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {destination,publicChecklist,publicReview} from './publish.mjs';

// Check tracked files only. Local drafts can be present in a teacher's clone.
const files=execFileSync('git',['ls-files','-z','--','students/*/homework/**'],{encoding:'utf8',maxBuffer:32*1024*1024}).split('\0').filter(Boolean);
const packs=new Map();
let reviews=0,items=0;
function read(path){
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.size>4000000) throw Error('Invalid public input');
  return JSON.parse(readFileSync(path,'utf8'));
}
for(const path of files.sort()){
  const [,student,,lesson,file]=path.split('/');
  const kind=file==='checklist-input.json'?'checklist':'review';
  try{
    if(destination(student,lesson,kind)!==path) throw Error();
    const input=read(path);
    if(kind==='checklist'){
      if(!isDeepStrictEqual(publicChecklist(input),input)) throw Error();
      packs.set(path,input);
      items+=input.blocks.reduce((n,b)=>n+b.tasks.length,0);
    }else{
      // Historic imports can carry a relative source path and printed number.
      for(const row of input.rows){
        if(row.locator!==undefined){
          if(typeof row.locator!=='string'||!/^(review_docs|tex_docs)\/[\w./-]+\.(tex|pdf) · (?:\d\d\.\d\d )?(exercise|formula) № \d+$/.test(row.locator)||row.locator.includes('..')) throw Error();
          delete row.locator;
        }
      }
      if(!isDeepStrictEqual(publicReview(input,packs.get(destination(student,lesson,'checklist'))),input)) throw Error();
      reviews++;
    }
  }catch{throw Error('Invalid public homework file: '+JSON.stringify(path));}
}
if(!packs.size) throw Error('Missing archive');
console.log({checklists:packs.size,reviews,items});

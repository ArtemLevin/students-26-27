import {destination} from './publish.mjs';
import {check,verifiedReview} from './materials.mjs';

import {signature,identify} from './ui/identity.mjs';
export function sources(student,paths,read){
  const entries=[];
  for(const path of paths){
    const [,owner,dir,lesson,name]=path.split('/');
    if(owner!==student||dir!=='homework'||name!=='checklist-input.json')continue;
    check(path===destination(owner,lesson,'checklist'),'source-path');
    const checklist=read(path);
    const tasks=checklist.blocks.flatMap(b=>b.tasks.map(t=>({...t,practiceDate:b.practiceDate})));
    entries.push({path,lesson,checklist,tasks,subject:checklist.plan.subject,key:signature(tasks)});
  }
  return entries;
}
export function resolveReview(file,data,entries){
  const hit=identify(data.sheet.rows,data.subject,entries);
  verifiedReview(data.sheet,hit.checklist);
  const path=destination(file.student,hit.lesson,'review');
  return {path:data.attempt===1?path:path.replace('review-input.json','attempts/'+data.attempt+'.json'),
    attempt:data.attempt,checklist:hit.path,sheet:data.sheet,subject:data.subject};
}

export {suggestions} from './ui/recovery.mjs';

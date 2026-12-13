import {destination} from './publish.mjs';
import {check,verifiedReview} from './materials.mjs';

// This key is only a shortlist. Revalidate the entire public sheet before writing.
function signature(rows){
  return JSON.stringify(rows.map(r=>JSON.stringify([r.practiceDate??null,r.stream,r.number,r.part,
    r.statement.trim().replace(/\s+/gu,' ')])).sort());
}
export function sources(student,paths,read){
  const entries=[];
  for(const path of paths){
    const [,owner,dir,lesson,name]=path.split('/');
    if(owner!==student||dir!=='homework'||name!=='checklist-input.json')continue;
    check(path===destination(owner,lesson,'checklist'),'source-path');
    const checklist=read(path);
    const tasks=checklist.blocks.flatMap(b=>b.tasks.map(t=>({...t,practiceDate:b.practiceDate})));
    entries.push({path,lesson,checklist,tasks,key:signature(tasks)});
  }
  return entries;
}
export function resolveReview(file,data,entries){
  const key=signature(data.sheet.rows);
  const hits=entries.filter(e=>e.key===key&&e.checklist.plan.subject===data.subject);
  check(hits.length,'missing-checklist');
  check(hits.length===1,'ambiguous-checklist');
  const [hit]=hits;
  verifiedReview(data.sheet,hit.checklist);
  const path=destination(file.student,hit.lesson,'review');
  return {path:data.attempt===1?path:path.replace('review-input.json','attempts/'+data.attempt+'.json'),
    attempt:data.attempt,checklist:hit.path,sheet:data.sheet,subject:data.subject};
}

// Historical reviews are evidence for manual inspection only. Compare numbered
// conditions, excluding worked solutions and follow-up exercises. Preserve signs.
function compact(s){
  return s.toLowerCase().replace(/−/g,'-').replace(/\{,\}/g,',')
    .replace(/\\(?:left|right|displaystyle|qquad|quad)\b/g,'')
    .replace(/\\[dt]frac/g,'\\frac').replace(/\\frac\s*(\d)\s*(\d)/g,'\\frac{$1}{$2}')
    .replace(/[\s$]|\\[()[\],!;]/gu,'').replace(/[.;]+$/,'');
}
export function suggestions(text,entries){
  const conditions=new Map();
  const sections=text.replace(/\\(?:task|tasktitle|taskhead|taskheading|reviewtitle|problem)\{(\d{1,3})\}/g,'Задание $1 ')
    .replace(/№\\,/g,'№ ').split(/(?:Задание|Задача)\s*(?:№\s*)?(\d{1,3})(?![\dа-яa-z])/iu);
  for(let n=1;n<sections.length;n+=2){
    const part=sections[n+1].slice(0,4000).split(/Ваше решение|Ваш ответ|Решение ученика|Задача на закрепление/iu)[0];
    const cue=/(?:Текст задания|Условие)[.}:\s]*/iu.exec(part);
    if(!cue)continue;
    const value=compact(part.slice(cue.index+cue[0].length).split(/\\(?:subsection|textbf|field|parthead|rubric|smalllabel|smallheading|topic|reviewhead|reviewline|rub|sub|reviewpart|reviewlabel|tagline|subpart|subhead)\b/)[0]);
    if(value.length>=9)conditions.set(+sections[n],value);
  }
  const hits=[];
  for(const e of entries){
    const numbers=[];
    for(const task of e.tasks){
      if(task.stream!=='exercise'||task.part!==0)continue;
      const body=conditions.get(task.number);
      if(!body)continue;
      const s=compact(task.statement);
      if(s.length>=9 && (body===s||s.length>=20&&body.endsWith(s)))numbers.push(task.number);
    }
    if(numbers.length)hits.push({lesson:e.lesson,numbers:[...new Set(numbers)]});
  }
  return hits.sort((a,b)=>b.numbers.length-a.numbers.length).slice(0,5);
}

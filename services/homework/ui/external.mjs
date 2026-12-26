import {sourceDate} from './source.mjs';
// Shared by the importer, offline builder and live reader. A missing checklist
// never creates an external work. Only this explicit, closed schema does.
function requireExternal(condition){
  if(!condition)throw Error('external-input');
}
function fields(value,names){
  requireExternal(value&&typeof value==='object'&&!Array.isArray(value)&&
    Object.keys(value).every(key=>names.includes(key)));
}
const results={
  CORRECT:['correct'],CORRECT_WITH_MINOR_NOTATION:['correct'],INCORRECT:['incorrect'],
  PARTIALLY_CORRECT:['partial'],INCOMPLETE:['partial','incorrect'],
  MISSING_REQUIRED_ELEMENT:['partial','incorrect'],CORRECT_ANSWER_WRONG_REASONING:['partial','incorrect']
};
export function isExternal(name){
  return /^\d{4}-\d\d-\d\d-external-/.test(name);
}
export function externalName(input){
  return [input.date,'external',input.subject,input.source,input.ref].join('-');
}
export function externalPath(input,n=input.attempt){
  return 'students/'+input.student+'/homework/'+externalName(input)+'/'+(n===1?'external-input':'attempts/'+n)+'.json';
}
export function externalItems(input,student,name,attempt){
  fields(input,['format','student','subject','source','ref','date','attempt','rows']);
  const {date,rows}=input;
  requireExternal(input.format==='haos-external-1'&&input.student===student&&typeof student==='string'&&
    /^[a-z0-9_]+$/.test(student)&&['math','physics','chemistry'].includes(input.subject)&&
    ['exam','school','book','other'].includes(input.source)&&typeof input.ref==='string'&&
    /^[1-9]\d{0,8}$/.test(input.ref)&&typeof date==='string'&&/^\d{4}-\d\d-\d\d$/.test(date)&&
    date>='2026-12-13'&&date<=new Date(Date.now()+10800000).toISOString().slice(0,10)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date&&
    name===externalName(input)&&Number.isInteger(attempt)&&attempt>=1&&attempt<=999&&input.attempt===attempt&&
    Array.isArray(rows)&&rows.length>0&&rows.length<=1000);
  const seen=new Map();
  const items=rows.map(row=>{
    fields(row,['number','part','status','answerVerdict','solutionVerdict']);
    const {number,part,status,answerVerdict:answer,solutionVerdict:solution}=row;
    requireExternal(Number.isInteger(number)&&number>0&&number<=99999&&Number.isInteger(part)&&part>=0&&part<=999);
    const parts=seen.get(number)??new Set();
    requireExternal(!parts.has(part)&&(!parts.size||part>0&&!parts.has(0)));
    parts.add(part);seen.set(number,parts);
    const task={number,part,status,stream:'exercise',required:false,dueAt:null,statement:'№ '+number+(part?'.'+part:'')};
    if(['UNKNOWN','NOT_PRESENTED','UNREADABLE'].includes(status)){
      requireExternal(answer===undefined&&solution===undefined);
      return task;
    }
    requireExternal(typeof status==='string'&&Object.hasOwn(results,status)&&results[status].includes(solution)&&
      ['correct','incorrect','unknown','missing','not_applicable'].includes(answer)&&
      (solution!=='correct'||['correct','not_applicable','unknown'].includes(answer))&&
      (status!=='CORRECT_ANSWER_WRONG_REASONING'||answer==='correct'));
    return {...task,answer,solution};
  });
  requireExternal(items.some(i=>i.status!=='UNKNOWN'));
  return items;
}

// Keep exact task coordinates and stable order across retries. A partial
// resubmission must retain UNKNOWN rows for items not shown this time.
export function externalWork(student,name,docs){
  const first=docs['external-input'];
  const items=externalItems(first,student,name,1);
  const history=[];
  for(let n=2;n<=Object.keys(docs).length;n++){
    const next=externalItems(docs['attempts/'+n],student,name,n);
    requireExternal(next.length===items.length&&next.every((i,k)=>i.number===items[k].number&&i.part===items[k].part));
    history.push(next.map(({status,answer,solution})=>({status,answer,solution})));
  }
  return {student,name,items,history,subject:first.subject,review:true,external:true,source:first.source,ref:first.ref};
}

export function externalMarker(file,meta){
  fields(meta,['format','type','input']);
  requireExternal(meta.format==='haos-material-3'&&meta.type==='external'&&file.kind==='review');
  const input=meta.input;
  fields(input,['format','student','subject','source','ref','date','attempt','rows']);
  const lesson=externalName(input);
  externalItems(input,file.student,lesson,input.attempt);
  const day=sourceDate(file.stem);
  requireExternal(day&&day<=new Date(Date.now()+10800000).toISOString().slice(0,10)&&
    (input.attempt===1?day===input.date:day>=input.date));
  const suffix=/-attempt-(\d+)$/i.exec(file.stem);
  requireExternal((!file.chemistry||input.subject==='chemistry')&&
    (input.attempt===1?!suffix:suffix?.[1]===String(input.attempt)));
  return {external:true,path:externalPath(input),value:input,attempt:input.attempt};
}

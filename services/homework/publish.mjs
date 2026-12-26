// The public archive has a smaller schema than the private register.
// Only explicit inputs for a single named lesson can reach GitHub.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {deadline,requireEvidence} from './ui/source.mjs';
import {structure,match} from './folders.mjs';

const repo='ArtemLevin/students-26-27';
function requireValue(ok,reason){if(!ok) throw Error(reason);}
const validText=s=>typeof s==='string' && !/(?:https?:\/\/|[\w.+-]+@[\w.-]+\.|\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b|github_pat_|ghp_)/i.test(s);

export function destination(student,lesson,kind){
  const day=lesson?.slice(0,10);
  requireValue(typeof student==='string' && /^[a-z0-9_]+$/.test(student) &&
    /^\d{4}-\d\d-\d\d(?:-[a-z0-9]+)*$/.test(lesson) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day &&
    !lesson.includes('-external-')&&['checklist','review'].includes(kind),'Invalid student, lesson date or kind');
  return 'students/'+student+'/homework/'+lesson+'/'+kind+'-input.json';
}

export function publicChecklist(input){
  const {plan,hasFigures,blocks}=input;
  const {version,subject,mode,days}=plan;
  requireValue(['math','physics','chemistry'].includes(subject),'Invalid subject');
  // Keep the private-register export minimal. Only a public checklist
  // (without teacher or student keys) may supply its own explicit dueAt.
  const allowDue=input.teacherKey==null&&plan.studentKey==null&&plan.checklistId==null;
  const dated=b=>b.practiceDate!=null?{practiceDate:b.practiceDate}:{};
  const out={teacherKey:null,timezone:null,hasFigures,
    plan:{version,studentKey:null,checklistId:null,subject,mode,
      days:days.map(d=>({...dated(d),exercises:d.exercises,formulas:d.formulas,
        parts:d.parts.map(({stream,number,count})=>({stream,number,count}))}))},
    blocks:blocks.map(b=>({...dated(b),...(allowDue&&b.dueAt!==undefined&&{dueAt:deadline(b.dueAt)}),tasks:b.tasks.map(({stream,number,part,statement,obligation})=>{
      requireValue(validText(statement),'Check statement for private data');
      return {stream,number,part,statement,obligation:obligation??null};
    })}))};
  structure(out);
  return out;
}

export function publicReview(sheet,checklist){
  requireValue(sheet.format==='haos-unbound-1','A public review needs checklist coordinates');
  requireEvidence(sheet);
  const out={format:sheet.format,rows:sheet.rows.map(r=>{
    const {practiceDate,stream,number,part,statement,status,answerVerdict,solutionVerdict}=r;
    return {practiceDate:practiceDate??null,stream,number,part,statement,status,
      ...(answerVerdict!=null&&{answerVerdict}),...(solutionVerdict!=null&&{solutionVerdict})};
  })};
  const pack=structure(checklist);
  const items=pack.flatMap(({manifest:m})=>m.leaves.map(l=>({...l,practiceDate:m.practiceDate})));
  requireValue(items.length===out.rows.length,'Include every item, using UNKNOWN for missing information');
  match(checklist,pack,items,out);
  return out;
}

export async function publish({student,lesson,kind,input},api){
  const path=destination(student,lesson,kind);
  const root='students/'+student;
  requireValue((await api(root))?.type==='dir','Unknown student');
  const read=async p=>{
    const file=await api(p);
    if(!file)return null;
    requireValue(file.type==='file' && file.encoding==='base64','Unexpected GitHub entry');
    return JSON.parse(Buffer.from(file.content,'base64').toString('utf8'));
  };
  const existing=await read(path);
  let value;
  if(kind==='checklist') value=publicChecklist(input);
  else{
    const source=await read(destination(student,lesson,'checklist'));
    requireValue(source,'Missing source checklist');
    value=publicReview(input,publicChecklist(source));
  }
  if(existing!==null){
    requireValue(isDeepStrictEqual(existing,value),'Conflict with existing file');
    return {path,created:false};
  }
  const bytes=Buffer.from(JSON.stringify(value,null,2)+'\n');
  requireValue(bytes.length<1000000,'Input too large for verification');
  // Omit sha: a competing create or an existing file must never be overwritten.
  await api(path,{branch:'main',message:'HAOS: add '+kind+' for '+lesson,content:bytes.toString('base64')});
  requireValue(isDeepStrictEqual(await read(path),value),'Remote verification failed');
  return {path,created:true};
}

async function github(path,data){
  const token=process.env.GH_TOKEN;
  requireValue(token,'Missing GH_TOKEN');
  const url='https://api.github.com/repos/'+repo+'/contents/'+path+(data?'':'?ref=main');
  const response=await fetch(url,{method:data?'PUT':'GET',redirect:'error',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:data?JSON.stringify(data):undefined});
  if(!data&&response.status===404)return undefined;
  requireValue(response.ok,'GitHub HTTP '+response.status);
  const result=await response.json();
  return Array.isArray(result)?{type:'dir'}:result;
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [student,lesson,kind,file]=process.argv.slice(2);
  try{
    const input=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
    const result=await publish({student,lesson,kind,input},github);
    console.log(result.created?'Created':'Unchanged','https://github.com/'+repo+'/blob/main/'+result.path);
  }catch(e){console.error('HAOS: publication not confirmed.',e instanceof SyntaxError?'Invalid JSON':e.message);process.exitCode=1;}
}

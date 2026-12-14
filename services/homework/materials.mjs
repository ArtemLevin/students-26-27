import {externalMarker} from './ui/external.mjs';
import {listedChecklist} from './ui/enumerated.mjs';
// Inputs are inert. Never compile submitted TeX or treat its contents as a path.
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';
import {destination,publicChecklist,publicReview} from './publish.mjs';
import {exercises} from '../../pipeline/homework/import-legacy.mjs';

export function check(value,reason){if(!value)throw Error(reason);}
const envelope='haos-material-1';
const normalized=s=>s.replace(/\s+/gu,' ').trim();
const subjects={математика:'math',физика:'physics',химия:'chemistry'};

export function describe(path){
  const m=/^students\/([a-z0-9_]+)\/((?:chemistry\/)?)(tex_do[cс]s|pdf_docs|review_docs)\/(?:[\w-]+\/)*([^/]+)\.(tex|pdf)$/iu.exec(path);
  if(!m)return;
  const [,student,prefix,dir,stem,ext]=m;
  const key=[student,prefix,dir==='review_docs'?'review':'checklist',path.split('/').slice(prefix?4:3).join('/').slice(0,-4)].join('/');
  return {student,key,path,stem,kind:dir==='review_docs'?'review':'checklist',ext:ext.toLowerCase(),chemistry:!!prefix};
}

export function marker(meta){
  return '% HAOS-BEGIN\n'+JSON.stringify(meta,null,2).split('\n').map(l=>'% '+l).join('\n')+'\n% HAOS-END\n';
}
export function parseMarker(text){
  const lines=text.split(/\r?\n/);
  const hits=lines.flatMap((l,i)=>/HAOS-(?:BEGIN|END)/.test(l)?[i]:[]);
  if(!hits.length)return null;
  const [a,b]=hits;
  check(hits.length===2 && /^\s*%\s*HAOS-BEGIN\s*$/.test(lines[a]) &&
    /^\s*%\s*HAOS-END\s*$/.test(lines[b]) && lines.slice(a+1,b).every(l=>/^\s*%/.test(l)),'marker');
  const data=JSON.parse(lines.slice(a+1,b).map(l=>l.replace(/^\s*% ?/,'')).join('\n'));
  check(data && (data.format===envelope||data.format==='haos-material-3'&&data.type==='external'||data.format==='haos-material-2'&&data.type==='review'),'format');
  if(data.format==='haos-material-2'||data.format==='haos-material-3'){
    check(lines.slice(0,a).join('\n').trimEnd().endsWith('\\end{document}')&&
      !lines.slice(b+1).join('').trim(),'marker-position');
  }
  return data;
}

function lessonFromStem(stem){
  const d=/^(\d\d)\.(\d\d)\.(\d\d|20\d\d)$/.exec(stem);
  return d?'20'+d[3].slice(-2)+'-'+d[2]+'-'+d[1]:stem;
}

// Some single-day checklists use a numbered macro, then continue the prompt
// below it with data, tables or a histogram. Retain the whole prompt verbatim.
function numberedTasks(training){
  check(!/\\(?:item|section|subsection|input|include|href|url|footnote|label|newcommand)\b|(?:решение|ответы)\s*[:}]/iu.test(training),'layout');
  const chunks=training.split(/^\s*\\task\{(\d+)\}(?=\{)/gm);
  check(chunks.length===21 && (training.match(/\\task\b/g)??[]).length===10,'count');
  const rows=[];
  for(let n=1;n<=10;n++){
    check(chunks[2*n-1]===String(n),'order');
    const body=chunks[2*n].replace(/(?:\s*\\clearpage|\s*\\topic\{Тренировочный блок \(продолжение\)\}|\s*\\key\{[^{}\n]+\})+\s*$/u,'').trim();
    check(/^\{[^\n]+\}(?:\s|$)/u.test(body)&&!/\\(?:topic|key|clearpage)\b/.test(body),'layout');
    let depth=0;
    for(const c of body.replace(/\\[{}]/g,'')){
      if(c==='{')depth++;
      if(c==='}')check(--depth>=0,'layout');
    }
    check(depth===0,'layout');
    rows.push('\\task{'+n+'}'+body);
  }
  return rows;
}

// Legacy mode accepts only a clearly bounded, single-stream practice section.
// PDF text is restricted to simple one-line prose, never reconstructed formulas.
function legacy(file,text){
  check(file.kind==='checklist','review-needs-source');
  const title=text.slice(0,2000).toLowerCase();
  const names=Object.keys(subjects).filter(s=>title.includes(s));
  check(names.length===1 && /чек[-‑ ]лист/u.test(title),'subject');
  const start=/тренировочный блок/iu.exec(text);
  check(start,'training');
  const block=text.slice(start.index);
  const end=/^\s*(?:\\[a-z]+\*?\{[^\n]{0,40})?ответы(?:\s|\}|$)/imu.exec(block);
  check(end,'answers');
  const training=block.slice(0,end.index);
  check(!/путь\s*[БВBC]|\d\d\.\d\d\.20\d\d|\\(?:daytitle|setcounter|includegraphics|begin\{tikzpicture)|самопроверка\s*[:}]/iu.test(training),'layout');
  const count=training.match(/(\d+)\s+(?:задани|задач|упражн)/iu);
  let rows;
  const numbered=file.ext==='tex' && /\\task\{\d+\}/.test(training);
  if(numbered){
    check(text.includes('\\topic{Тренировочный блок}')&&text.includes('\\topic{Ответы}'),'layout');
    check(!/ответы|комментарий преподавателя|примечание|разбор решения|домашний адрес/iu.test(training),'layout');
    check(!/\d\d\.\d\d\.\d\d|\\(?:chapter|day)\b|формул(?:ы|а) по памяти/iu.test(training),'layout');
    rows=numberedTasks(training);
  }else if(file.ext==='tex'){
    rows=exercises(training);
    check(rows.length===Array.from(training.matchAll(/\\item\b/g)).length,'list');
  }else{
    const lines=training.split('\n').map(l=>l.trim()).filter(Boolean);
    const first=lines.findIndex(l=>/^1[.)]\s/.test(l));
    check(first>0 && count,'pdf-layout');
    rows=lines.slice(first).map((line,i)=>{
      const m=/^(\d+)[.)]\s+([А-ЯЁа-яё0-9 ,.!?«»—–-]+[.?])$/u.exec(line);
      check(m && +m[1]===i+1,'pdf-layout');
      return m[2];
    });
  }
  check(rows.length>0 && (count?rows.length===+count[1]:rows.length===10),'count');
  const tasks=rows.map((statement,i)=>({stream:'exercise',number:i+1,part:0,statement,obligation:null}));
  return {format:envelope,type:'checklist',assignmentId:file.student+'/'+lessonFromStem(file.stem),
    input:{hasFigures:numbered&&/\\hist\b/.test(training),plan:{version:1,subject:subjects[names[0]],mode:'A',
      days:[{exercises:tasks.length,formulas:0,parts:[]}]},blocks:[{tasks}]}};
}

export function decode(file,bytes){
  check(bytes.length>0 && bytes.length<=25000000,'size');
  let text,meta,listed;
  if(file.ext==='tex'){
    const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    meta=parseMarker(raw);
    text=raw.replace(/(?<!\\)%.*/g,'').split('\\begin{document}')[1]?.split('\\end{document}')[0];
    check(text,'tex');
    if(file.kind==='checklist'){
      // A marked document outside this layout still follows the generic verifier.
      try{listed=listedChecklist(raw);}catch(e){if(!meta)throw e;}
      const input=listed;
      if(input){
        check(!file.chemistry||input.plan.subject==='chemistry','subject');
        if(meta){
          check(meta.type==='checklist'&&isDeepStrictEqual(meta.input,input),'statement');
        }else return {path:destination(file.student,lessonFromStem(file.stem),'checklist'),
          value:publicChecklist(input),attempt:1};
      }
    }
  }else{
    text=execFileSync('pdftotext',['-layout','-','-'],{input:bytes,encoding:'utf8',timeout:12000,maxBuffer:4000000});
  }
  if(!meta && file.kind==='review')return {historical:text};
  if(meta?.format==='haos-material-3')return externalMarker(file,meta);
  const data=meta??legacy(file,text);
  const [student,lesson,...rest]=data.assignmentId.split('/');
  check(student===file.student && !rest.length && file.kind===data.type,'identity');

  const attempt=data.attempt??1;
  check(Number.isSafeInteger(attempt) && attempt>0 && attempt<=999,'attempt');
  const strict=data.format==='haos-material-2';
  if(strict){
    check(Object.keys(data).every(k=>['format','type','assignmentId','attempt','subject','input'].includes(k)),'non-public');
    check(['math','chemistry','physics'].includes(data.subject)&&(!file.chemistry||data.subject==='chemistry'),'subject');
    check(data.attempt===attempt,'attempt');
    const suffix=/-attempt-(\d+)$/i.exec(file.stem);
    check(attempt===1?!suffix:suffix?.[1]===String(attempt),'attempt-name');
    check(Array.isArray(data.input?.rows)&&data.input.rows.some(r=>r.status!=='UNKNOWN'),'empty-review');
    if(lesson==='auto')return {automatic:true,subject:data.subject,attempt,sheet:data.input};
  }
  let path=destination(student,lesson,file.kind);
  if(file.kind==='checklist'){
    const date=lessonFromStem(file.stem.replace(/^(\d{2}\.\d{2}\.(?:20\d{2}|\d{2}))[-_].*$/,'$1'));
    check(attempt===1 && /^\d{4}-\d{2}-\d{2}/.test(date) && lesson.slice(0,10)===date.slice(0,10),'date');
    const value=publicChecklist(data.input);
    check(!file.chemistry||value.plan.subject==='chemistry','subject');
    if(meta&&!listed){
      check(isDeepStrictEqual(meta.input,value),'non-public');
      const training=text.split(/тренировочный блок/iu).slice(1).join(' ').split(/^\s*\\[a-z]+\*?\{[^\n]{0,40}ответы/imu)[0];
      const body=normalized(training);
      check(body.length>0,'training');
      const flat=exercises('Тренировочный блок\n'+training);
      if(flat.length && value.plan.mode==='A' && !value.plan.days[0].parts.length){
        check(flat.length===value.blocks[0].tasks.length,'count');
        check(flat.every((s,i)=>normalized(s)===normalized(value.blocks[0].tasks[i].statement)),'order');
      }
      for(const block of value.blocks)for(const task of block.tasks){
        check(body.includes(normalized(task.statement)),'statement');
      }
    }
    return {path,value,attempt};
  }
  if(attempt>1)path=path.replace('review-input.json','attempts/'+attempt+'.json');
  return {path,attempt,checklist:destination(student,lesson,'checklist'),sheet:data.input,...(strict&&{subject:data.subject})};
}

export function verifiedReview(sheet,checklist){
  check(checklist,'missing-checklist');
  const value=publicReview(sheet,checklist);
  check(isDeepStrictEqual(value,sheet),'non-public');
  return value;
}

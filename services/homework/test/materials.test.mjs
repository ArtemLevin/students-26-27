import test from 'node:test';
import assert from 'node:assert/strict';
import {ingest} from '../ingest.mjs';
import {marker} from '../materials.mjs';
import {publicChecklist} from '../publish.mjs';
import {render} from '../../../pipeline/homework/render-fixture.mjs';

const file='students/demo/tex_docs/12.12.26.tex',review='students/demo/review_docs/16.12.26.tex';
const pdf='students/demo/pdf_docs/12.12.26.pdf';
const tasks=['Найдите сумму пяти и двух.','Вычтите три из пяти.'].map((statement,i)=>({
  statement,number:i+1,part:0,stream:'exercise',obligation:null}));
const base={format:'haos-material-1',assignmentId:'demo/2026-12-12'};
const lesson={...base,type:'checklist',input:publicChecklist({hasFigures:false,
  plan:{version:1,subject:'math',mode:'A',days:[{exercises:2,formulas:0,parts:[]}]},blocks:[{tasks}]})};
const sheet={...base,type:'review',attempt:1,input:{format:'haos-unbound-1',
  rows:tasks.map(({obligation,...i})=>({...i,practiceDate:null,status:'UNKNOWN'}))}};
const text=String.raw`\begin{document}
МАТЕМАТИКА Чек-лист
\section*{Тренировочный блок}
Путь А / 2 задания
\begin{enumerate}
\item Найдите сумму пяти и двух.
\item Вычтите три из пяти.
\end{enumerate}
\section*{Ответы}
1. 7
2. 2
\end{document}
`;
const bytes=m=>Buffer.from(text+marker(m));
function setup(){
  const files=new Map();
  return {files,run:source=>ingest(Object.keys(source),p=>source[p],{
    list:()=>[...files.keys()],read:p=>files.get(p),create:(p,v)=>{assert(!files.has(p));files.set(p,v);}
  })};
}
test('pair, repeat, new attempt, no overwriting',()=>{
  const {run,files}=setup(),source={[review]:bytes({...sheet,input:strict.input}),[pdf]:Buffer.from('bad'),[file]:bytes(lesson)};
  assert.equal(run(source).created.length,2);
  assert.equal(run(source).unchanged.length,2);
  assert.equal(run({[review]:bytes({...sheet,input:strict.input,attempt:3})}).queue.length,1);
  assert.match(run({[review]:bytes({...sheet,input:strict.input,attempt:2})}).created[0],/attempts\/2.json/);
  const updated=structuredClone(lesson);
  updated.input.hasFigures=true;
  assert.equal(run({[file]:bytes(updated),[review]:bytes(sheet)}).queue.length,2);
  assert.equal(files.size,3);
});
test('incorrect identities, leaks, duplicate markers and mismatches fail closed',()=>{
  const {run}=setup();
  const privateData=structuredClone(lesson);
  privateData.input.teacherKey='secret';
  for(const value of [bytes(privateData),bytes({...lesson,assignmentId:'other/2026-12-12'}),
    bytes({...lesson,assignmentId:'demo/2026-12-11'}),Buffer.from(text+marker(lesson)+marker(lesson)),
    Buffer.from(text+'% HAOS-BEGIN\n'),Buffer.from(text.replace('пяти','шести')+marker(lesson))]){
    assert.equal(run({[file]:value}).queue.length,1);
  }
  assert.equal(run({[review]:bytes(sheet)}).queue.length,1);
  assert.equal(run({[file]:bytes(lesson)}).created.length,1);
  const wrong=structuredClone(sheet);
  wrong.input.rows[0].statement='Другая задача';
  assert.equal(run({[review]:bytes(wrong)}).queue.length,1);
  assert.equal(run({[review]:Buffer.from(text)}).queue.length,1);
});
test('legacy list and PDF-only text with explicit count, no answer leakage',()=>{
  const {run,files}=setup();
  assert.equal(run({[file]:Buffer.from(text)}).created.length,1);
  assert.deepEqual([...files.values()][0],lesson.input);
  const lines=['МАТЕМАТИКА Чек-лист','Тренировочный блок 2 задания','1. '+tasks[0].statement,'2. '+tasks[1].statement,'Ответы'];
  assert.equal(run({[pdf]:render(lines)}).unchanged.length,1);
  assert.equal(run({[pdf]:render(lines.filter((_,i)=>i!==3))}).queue.length,1);
});

const strict={...sheet,subject:'math',format:'haos-material-2',assignmentId:'demo/auto',
  input:{...sheet.input,rows:sheet.input.rows.map((r,i)=>i?r:{...r,status:'CORRECT',answerVerdict:'correct',solutionVerdict:'correct'})}};
const lessonPath='students/demo/homework/2026-12-12/checklist-input.json';
test('v2 resolves a complete sheet by student, subject and full coordinates, in either upload order',()=>{
  for(const simultaneous of [true,false]){
    const {files,run}=setup();
    if(!simultaneous)run({[file]:bytes(lesson)});
    const result=run({[review]:bytes(strict),...(simultaneous&&{[file]:bytes(lesson)})});
    assert.deepEqual(result.queue,[]);
    const path=lessonPath.replace('checklist','review');
    assert.deepEqual(files.get(path),strict.input);
    assert.deepEqual(run({[review]:bytes(strict)}).unchanged,[path]);
    const second=review.replace('.tex','-attempt-2.tex');
    assert.match(run({[second]:bytes({...strict,attempt:2})}).created[0],/attempts\/2.json/);
    const changed=structuredClone(strict);
    changed.input.rows.reverse();
    assert.equal(run({[review]:bytes(changed)}).queue[0].reason,'version-conflict');
  }
});
test('auto cannot choose between identical lessons or substitute another owner or subject',()=>{
  const {files,run}=setup();
  const reason=meta=>run({[review]:bytes(meta)}).queue[0].reason;
  files.set(lessonPath.replace('/demo/','/other/'),lesson.input);
  assert.equal(reason(strict),'missing-checklist');
  files.set(lessonPath,lesson.input);
  assert.equal(reason({...strict,subject:'physics'}),'missing-checklist');
  files.set(lessonPath.replace('12-12','12-11'),lesson.input);
  assert.equal(reason(strict),'ambiguous-checklist');
  const explicit={...strict,assignmentId:base.assignmentId};
  assert.equal(reason({...explicit,subject:'chemistry'}),'subject');
  assert.equal(reason({...explicit,assignmentId:'other/2026-12-12'}),'identity');
  assert.equal(files.size,3);
  assert.equal(run({[review]:bytes(explicit)}).created.length,1);
});
test('strict reviews fail closed on missing attempts, leaks, ungraded sheets or altered coordinates',()=>{
  const {run,files}=setup();
  files.set(lessonPath,lesson.input);
  for(const mutate of [
    m=>delete m.attempt,m=>m.attempt=2,m=>m.note='private',m=>m.input.rows[0].locator='private',
    m=>m.input=sheet.input,m=>m.input.rows.pop(),m=>m.input.rows[1]=m.input.rows[0],
    m=>m.input.rows[0].practiceDate='2026-12-10',m=>m.input.rows[1].part=1,
    m=>m.input.rows[0].statement+='!',m=>m.input.rows[0].solutionVerdict='incorrect',
    m=>m.input.rows[1].answerVerdict='incorrect'
  ]){
    const value=structuredClone(strict);
    mutate(value);
    assert.equal(run({[review]:bytes(value)}).queue.length,1);
  }
  assert.equal(run({[review]:Buffer.from(marker(strict)+text)}).queue[0].reason,'marker-position');
  assert.equal(run({[review.replace('.tex','-attempt-2.tex')]:bytes({...strict,attempt:2})}).queue[0].reason,'missing-attempt');
  assert.equal(files.size,1);
});
test('a concurrent checklist conflict cannot redirect an automatic review',()=>{
  const {files,run}=setup();
  files.set(lessonPath,lesson.input);
  files.set(lessonPath.replace('12-12','12-11'),lesson.input);
  const updated=structuredClone(lesson);
  updated.input.hasFigures=true;
  const r=run({[review]:bytes(strict),[file]:bytes(updated)});
  assert.equal(r.created.length,0);
  assert.equal(r.queue.length,2);
});
test('legacy candidates are restricted to conditions, never imported from prose or answers',()=>{
  const {files,run}=setup();
  files.set(lessonPath,lesson.input);
  const body=String.raw`\begin{document}
\task{1}{Тема}
\textbf{Условие.} Найдите сумму пяти и двух.
\textbf{Ваше решение.} Верно.
\section*{Задание 2}
\textbf{Условие.} Другая задача.
\textbf{Ваше решение.} Вычтите три из пяти.
\end{document}`;
  const r=run({[review]:Buffer.from(body)});
  assert.deepEqual(r.queue[0].candidates,[{lesson:'2026-12-12',numbers:[1]}]);
  assert.equal(files.size,1);
  const pdfReview=render(['Задание 1','Условие. Найдите сумму пяти и двух.','Ваш ответ. Верно.']);
  assert.equal(run({[review.replace('.tex','.pdf')]:pdfReview}).queue[0].reason,'review-needs-source');
  assert.equal(files.size,1);
});
test('a later checklist retries only previously unmatched v2 reviews for its own learner',()=>{
  const files=new Map();
  const prior='students/demo/review_docs/old.tex';
  const store={list:()=>[...files.keys()],read:p=>files.get(p),create:(p,v)=>files.set(p,v),
    priorReviews:()=>[review,prior,'students/another/review_docs/old.tex']};
  const source={[file]:bytes(lesson),[review]:bytes(strict),[prior]:bytes({...strict,assignmentId:'demo/2026-09-10'})};
  const run=path=>ingest([path],p=>{assert.ok(source[p]);return source[p];},store);
  assert.equal(run(review).queue[0].reason,'missing-checklist');
  assert.equal(files.size,0);
  const retry=run(file);
  assert.equal(retry.created.length,2);
  assert.equal(retry.queue.length,0);
  assert.equal(files.size,2);
  assert.equal(run(file).created.length,0);
});
test('topic headings delimit multiple numbered conditions without leaking a solution',()=>{
  const {files,run}=setup();
  files.set(lessonPath,lesson.input);
  const body=String.raw`\begin{document}
\section*{Задание 1. Сумма}
\topic{Условие}
Найдите сумму пяти и двух.
\topic{Ваше решение и ответ}
Вычтите три из пяти.
\section*{Задание 2. Разность}
\topic{Условие}
Вычтите три из пяти.
\topic{Ваше решение и ответ}
Ответ.
\end{document}`;
  assert.deepEqual(run({[review]:Buffer.from(body)}).queue[0].candidates,
    [{lesson:'2026-12-12',numbers:[1,2]}]);
  assert.equal(files.size,1);
});

test('multi-page numbered TeX retains tables and histogram data, excludes levels and answers',()=>{
  const numbered=Array.from({length:10},(_,i)=>
    (i===5?'\\clearpage\n\\topic{Тренировочный блок (продолжение)}\n\\key{Вторая часть}\n':'')+
    '\\task{'+(i+1)+'}{Найдите частоту.}'+
    (i===3?'\n\\begin{tabular}{lr}Частота&4\\end{tabular}':'')+
    (i===8?'\n\\hist{0/2,1/3}{3}{0/0,1/10}{баллы}':'')).join('\n');
  const raw='\\begin{document}\nМАТЕМАТИКА Чек-лист\n\\topic{Тренировочный блок}\n'+numbered+
    '\n\\clearpage\n\\topic{Ответы}\nСекрет\n\\end{document}';
  const {run,files}=setup();
  assert.equal(run({[file]:Buffer.from(raw)}).created.length,1);
  const c=files.get(lessonPath),tasks=c.blocks[0].tasks;
  assert.equal(tasks.length,10);
  assert.equal(c.hasFigures,true);
  assert.match(tasks[3].statement,/Частота&4/);
  assert.match(tasks[8].statement,/0\/2,1\/3/);
  assert.doesNotMatch(JSON.stringify(c),/Секрет|clearpage|продолжение|Вторая часть/);
  for(const malformed of [raw.replace('task{6}','task{5}'),raw.replace('task{6}','item'),
    raw.replace('Найдите частоту.}','Найдите частоту.'),raw.replace('Ответы','Итоги')]){
    assert.equal(setup().run({[file]:Buffer.from(malformed)}).queue.length,1);
  }
});
test('out-of-order TeX deliveries replay dependent retries without overwrites',()=>{
  for(const order of [[2,1],[3,1,2],[3,2,1]]){
    const files=new Map([[lessonPath,lesson.input]]),docs=new Map();
    const store={list:()=>[...files.keys()],read:p=>files.get(p),priorReviews:()=>[...docs.keys()],
      create:(p,v)=>{assert.ok(!files.has(p));files.set(p,v);}};
    for(const n of order){
      const path=n===1?review:review.replace('.tex','-attempt-'+n+'.tex');
      docs.set(path,bytes({...strict,attempt:n}));
      ingest([path],p=>docs.get(p),store);
    }
    assert.equal(files.size,order.length+1);
    assert.deepEqual(ingest([review],p=>docs.get(p),store).created,[]);
  }
});

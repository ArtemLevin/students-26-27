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
    read:p=>files.get(p),create:(p,v)=>{assert(!files.has(p));files.set(p,v);}
  })};
}
test('pair, repeat, new attempt, no overwriting',()=>{
  const {run,files}=setup(),source={[review]:bytes(sheet),[pdf]:Buffer.from('bad'),[file]:bytes(lesson)};
  assert.equal(run(source).created.length,2);
  assert.equal(run(source).unchanged.length,2);
  assert.equal(run({[review]:bytes({...sheet,attempt:3})}).queue.length,1);
  assert.match(run({[review]:bytes({...sheet,attempt:2})}).created[0],/attempts\/2.json/);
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

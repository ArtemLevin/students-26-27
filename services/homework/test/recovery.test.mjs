import test from 'node:test';
import assert from 'node:assert/strict';
import {evidence} from '../ui/recovery.mjs';
import {preflight} from '../preflight.mjs';
import {marker} from '../materials.mjs';
import {publicChecklist} from '../publish.mjs';

const statement='Решите уравнение: $|x-2|+|x+1|=5$.';
const task={statement,number:1,stream:'exercise',part:0};
const e={lesson:'2026-12-10',subject:'math',tasks:[task]};
const body=String.raw`\begin{document}
\task{1}{Модули}
\block{Текст задания}
Решите уравнение $|x-2|+|x+1|=5$.
\block{Ваше решение}
Решите уравнение: $|x+2|+|x+1|=5$.
\end{document}
`;
test('strict recovery preserves signs, case, numbering and distinct dates',()=>{
  const changed=statement=>({...e,tasks:[{...task,statement}]});
  const data=evidence(body,[e,{...e,lesson:'2026-12-11'},changed(statement.replace('-','+')),
    changed(statement.replace('x','X')),{...e,tasks:[task,task]},{...e,lesson:'2026-12-15'}],
    {date:'2026-12-14'});
  assert.equal(data.matches,2);
  assert.deepEqual(data.candidates.map(c=>c.lesson),['2026-12-10','2026-12-11']);
  assert.equal(evidence(body,[e],{chemistry:true}).matches,0);
  assert.equal(evidence(body+body,[e]).matches,0);
  assert.equal(evidence(body.replace('task{1}','task{2}'),[e]).matches,0);
});
const path='students/demo/review_docs/14.12.26.tex',key='students/demo/homework/2026-12-10/checklist-input.json';
const pack=publicChecklist({hasFigures:false,plan:{version:1,subject:'math',mode:'A',days:[{exercises:1,formulas:0,parts:[]}]},
  blocks:[{tasks:[{...task,obligation:null}]}]});
const input={format:'haos-unbound-1',rows:[{...task,practiceDate:null,status:'INCORRECT',answerVerdict:'incorrect',solutionVerdict:'incorrect'}]};
const meta={format:'haos-material-2',type:'review',assignmentId:'demo/auto',attempt:1,subject:'math',input};
const store={list:()=>[key],read:k=>k===key?pack:undefined};
const run=(text,opts={},db=store)=>preflight('demo',path,Buffer.from(text),db,opts);
test('preflight reads real payload, verifies JSON and does not write or guess',()=>{
  assert.equal(run(body+marker(meta),{input}).status,'ready');
  assert.throws(()=>run(body),/missing-marker/);
  assert.throws(()=>run(body+marker(meta),{input:{}}),/json-drift/);
  assert.throws(()=>run(body+marker(meta)+marker(meta)),/marker/);
  assert.throws(()=>run(body+marker(meta),{unlinked:true}),/review-marker/);
  assert.throws(()=>run(body+marker(meta),{},{list:()=>[key,key.replace('10','11')],read:()=>pack}),/ambiguous/);
  assert.throws(()=>run(body+marker(meta),{},{...store,read:p=>p===key?pack:{}}),/version-conflict/);
  assert.throws(()=>run(body+marker({...meta,attempt:2})),/attempt-name/);
  const pending=run(body,{unlinked:true});
  assert.equal(pending.registered,false);
  assert.equal(pending.candidates.length,1);
});

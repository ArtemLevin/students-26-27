import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {sourceDate,operations} from '../operations.mjs';
import {marker} from '../materials.mjs';
import {publicChecklist} from '../publish.mjs';
import {concerns,inWindow,project,summary} from '../ui/analytics.mjs';
import {nextLesson} from '../ui/plans.mjs';

function fixtures(t){
  const root=mkdtempSync(join(tmpdir(),'ops-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const save=(folder,file,value)=>{
    const dir=join(root,'demo',folder);
    mkdirSync(dir,{recursive:true});
    writeFileSync(join(dir,file),typeof value==='string'?value:JSON.stringify(value));
  };
  const task={statement:'Решите уравнение 2x=12',stream:'exercise',number:1,part:0,obligation:null};
  const source=publicChecklist({hasFigures:false,plan:{version:1,subject:'math',mode:'A',
    days:[{exercises:1,formulas:0,parts:[]}]},blocks:[{tasks:[task]}]});
  const {obligation,...fields}=task;
  const sheet={format:'haos-unbound-1',rows:[{...fields,practiceDate:null,status:'INCORRECT',answerVerdict:'incorrect',solutionVerdict:'incorrect'}]};
  const tex=String.raw`\begin{document}
Текст для ученика
\end{document}
`;
  return {save,source,sheet,tex,read:()=>operations(root)};
}
test('lesson dates isolate coverage, recommendations and file dates at launch',()=>{
  assert.equal(sourceDate('review_13.12.26-attempt-2'),'2026-12-13');
  assert.equal(sourceDate('2026-12-13_review'),'2026-12-13');
  assert.equal(sourceDate('31.02.26'),undefined);
  const items=[{stream:'exercise',statement:'Решите уравнение 2x=12',solution:'incorrect',status:'INCORRECT'}];
  const all=project(['2026-12-12','2026-12-13-math','2027-01-01'].map(name=>({name,student:'a',subject:'math',review:true,items})));
  const current=all.filter(w=>inWindow(w.date,'current'));
  assert.equal(summary(current).works,2);
  assert.equal(nextLesson(current)[0].difficultyDates,2);
  assert.equal(nextLesson(all.filter(w=>inWindow(w.date,'archive')))[0].kind,'single');
  assert.ok(all.every(w=>inWindow(w.date,'all')));
});
test('a late review links to the old lesson without attributing old scores to the new period',t=>{
  const {save,read,tex,source,sheet}=fixtures(t);
  save('homework/2026-12-10','checklist-input.json',source);
  save('review_docs','13.12.26.tex',tex);
  save('review_docs','13.12.26.pdf','ignored');
  save('review_docs','12.12.26.tex',tex);
  assert.equal(read().materials[0].state,'unbound');
  sheet.rows[0].locator='review_docs/13.12.26.tex · exercise № 1';
  save('homework/2026-12-10','review-input.json',sheet);
  const result=read();
  assert.equal(result.materials.length,1);
  assert.equal(result.materials[0].state,'manual');
  assert.equal(result.materials[0].lesson,'2026-12-10');
  assert.ok(!JSON.stringify(result).includes('Текст для ученика'));
});
test('unregistered, matched and conflicting structured materials remain read-only',t=>{
  const {save,read,tex,source,sheet}=fixtures(t);
  const meta={format:'haos-material-2',type:'review',attempt:1,assignmentId:'demo/auto',subject:'math',input:sheet};
  save('review_docs','14.12.26.tex',tex+marker(meta));
  assert.equal(read().materials[0].state,'missing-checklist');
  save('homework/2026-12-13','checklist-input.json',source);
  assert.equal(read().materials[0].state,'pending');
  assert.equal(read().works[0].review,undefined);
  save('homework/2026-12-13','review-input.json',sheet);
  assert.equal(read().materials[0].state,'linked');
  sheet.rows[0].answerVerdict='missing';
  save('review_docs','14.12.26.tex',tex+marker(meta));
  assert.equal(read().materials[0].state,'conflict');
  assert.equal(read().works[0].items[0].answer,'incorrect');
});
test('issue priority and unknown or unreadable evidence are distinct from an absent review',()=>{
  const a={name:'2026-12-13',items:[{status:'UNKNOWN'},{status:'UNREADABLE'}]};
  assert.deepEqual(concerns([a,{...a,review:true},{...a,issue:'file'}]).map(x=>x.key),
    ['issue','UNREADABLE','partialReview','noReview']);
});

test('wrong row counts are flagged without writing a verdict',t=>{
  const {save,read,tex,source,sheet}=fixtures(t);
  save('homework/2026-12-13','checklist-input.json',source);
  sheet.rows.push({...sheet.rows[0],number:2});
  save('review_docs','13.12.26.tex',tex+marker({format:'haos-material-2',type:'review',attempt:1,
    assignmentId:'demo/2026-12-13',subject:'math',input:sheet}));
  const result=read();
  assert.equal(result.materials[0].state,'count');
  assert.equal(result.works[0].items[0].status,'UNKNOWN');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { render } from './render-fixture.mjs';
import { golden, id } from '../../contracts/homework-analytics-v1/fixtures/golden.mjs';
import { verifyPdf } from './pdf.mjs';

const plan={version:1,studentKey:id(1),checklistId:id(100),subject:'math',mode:'C',
  days:[{practiceDate:'2026-01-02',exercises:1,formulas:1,
    parts:[{stream:'exercise',number:1,count:2}]}]};
const {assignment}=golden();
assignment.items=assignment.items.slice(0,3);
const manifest={version:1,checklistId:id(100),assignmentId:id(2),revision:1,mode:'C',
  practiceDate:'2026-01-02',leaves:['Площадь квадрата','Найдите 12 − 5','Найдите 7 + 4']
    .map((statement,i)=>({itemId:id(10+i),stream:i?'exercise':'formula',number:1,part:i,statement}))};
const snapshots=[{assignment,manifest}];
const lines=['Пример 1) Найдите 7 + 4','Тренировочный блок','02.01.2026','Формулы',
  '1) Площадь квадрата','Упражнения','1.1) Найдите 12 − 5','1.2) Найдите 7 + 4','Ответы','7 и 11'];

test('final PDF bytes, Cyrillic, two streams, subparts and page breaks',()=>{
  const pdf=render(lines);
  const report=verifyPdf(plan,snapshots,pdf);
  assert.equal(report.status,'text_verified');
  assert.equal(report.units,3);
  assert.match(report.sha256,/^[a-f0-9]{64}$/);
  assert.equal(verifyPdf(plan,snapshots,pdf,{hasFigures:true}).reason,'visual_math');
  assert.equal(verifyPdf(plan,snapshots,Buffer.from('%PDF-invalid')).reason,'extraction');
  assert.throws(()=>verifyPdf(plan,snapshots,Buffer.from('not pdf')));
});

for (const [label,edit] of Object.entries({
  missing:a=>a.splice(7,1), repeated:a=>a.splice(8,0,a[7]),
  wrongSign:a=>a[6]=a[6].replace('−','+'), date:a=>a[2]='03.01.2026',
  swapped:a=>[a[6],a[7]]=[a[7],a[6]], ambiguous:a=>a.push('Тренировочный блок'),
  noAnswers:a=>a.splice(8,1)
})) test('flag PDF '+label,()=>{
  const copy=[...lines];
  edit(copy);
  assert.equal(verifyPdf(plan,snapshots,render(copy)).status,'review_required');
});

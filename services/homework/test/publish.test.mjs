import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {publish,destination,publicChecklist,publicReview} from '../publish.mjs';

const input=JSON.parse(readFileSync(new URL('../../../contracts/homework-analytics-v1/fixtures/checklist-input.json',import.meta.url)));
const job={student:'sample',lesson:'2026-01-01',kind:'checklist',input};
const review={format:'haos-unbound-1',rows:input.blocks.map(b=>({...b.tasks[0],practiceDate:b.practiceDate,status:'NOT_PRESENTED',locator:'secret',error:{note:'secret'}}))};

test('create once, read back, separate same-day lessons and reject conflicts',async()=>{
  const files=new Map([['students/sample',{type:'dir'}]]);
  const api=async(path,data)=>{
    if(!data)return files.get(path);
    assert.ok(!files.has(path) && !data.sha && data.branch==='main');
    files.set(path,{type:'file',content:data.content,encoding:'base64'});
  };
  assert.ok((await publish(job,api)).created);
  assert.equal((await publish(job,api)).created,false);
  await assert.rejects(publish({...job,input:{...input,hasFigures:!input.hasFigures}},api),/Conflict/);
  const row=await publish({...job,kind:'review',input:review},api);
  assert.doesNotMatch(Buffer.from(files.get(row.path).content,'base64').toString(),/secret|locator/);
  assert.ok((await publish({...job,lesson:'2026-01-01-physics'},api)).created);
  await assert.rejects(publish({...job,student:'unknown'},api),/Unknown student/);
  await assert.rejects(publish({...job,lesson:'2026-01-03',kind:'review',input:review},api));
});
test('public fields, scope and complete matching',()=>{
  const copy=publicChecklist(input);
  assert.doesNotMatch(JSON.stringify(copy),/00000000-|dueAt|Europe/);
  for(const key of ['../test','a/b','a.b'])assert.throws(()=>destination(key,job.lesson,'review'));
  for(const date of ['2026-02-29','2026-01-01/../','2026-01-01-'])assert.throws(()=>destination('a',date,'review'));
  for(const rows of [[review.rows[0]],[review.rows[0],review.rows[0]],[review.rows[0],{...review.rows[1],statement:'wrong'}]])
    assert.throws(()=>publicReview({...review,rows},copy));
  assert.throws(()=>publicReview({...review,format:'haos-review-1'},copy));
});
test('failed verification is not a successful publish',async()=>{
  await assert.rejects(publish(job,async p=>p==='students/sample'?{type:'dir'}:undefined),/verification/);
});
test('all-unknown public drafts are rejected',()=>{
  assert.throws(()=>publicReview({...review,rows:review.rows.map(r=>({...r,status:'UNKNOWN'}))},publicChecklist(input)),/empty-review/);
});
test('a public checklist may supply a deadline without publishing private dates by default',()=>{
  const copy=publicChecklist(input);
  assert.equal(copy.blocks[0].dueAt,undefined);
  copy.blocks[0].dueAt=input.blocks[0].dueAt;
  assert.deepEqual(publicChecklist(copy),copy);
  copy.blocks[0].dueAt='2026-02-30T12:00:00Z';
  assert.throws(()=>publicChecklist(copy),/dueAt/);
});

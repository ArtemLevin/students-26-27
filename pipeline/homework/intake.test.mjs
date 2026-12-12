import { reconcileDrafts } from './reconcile.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { golden, id } from '../../contracts/homework-analytics-v1/fixtures/golden.mjs';
import { previewReview } from './intake.mjs';

function example(offset=0) {
  const {assignment:a, submissions} = golden();
  a.id = id(offset+2);
  a.items = a.items.slice(0,2);
  const leaves = a.items.map((item,i)=>{
    item.id = id(offset+10+i);
    return {itemId:item.id,stream:'exercise',number:1,part:i+1,statement:'Пример '+(i+1)};
  });
  const link = {assignmentId:a.id,revision:1};
  const manifest = {version:1,checklistId:id(333),mode:'A',...link,leaves};
  const observations = submissions.slice(0,2).map((s,i)=>{
    s.assignmentId=a.id;
    s.id=id(offset+30+i);
    s.attachmentRefs=[id(offset+60+i)];
    const attempt=s.attempts[0];
    attempt.id=id(offset+40+i);
    attempt.itemId=leaves[i].itemId;
    return {itemId:attempt.itemId,attemptId:attempt.id,status:'CORRECT',
      evidenceRef:s.attachmentRefs[0],locator:'стр. 1'};
  });
  const draft={version:1,batchId:id(444),studentKey:a.studentKey,
    groups:[{...link,observations}],unmatchedEvidenceRefs:[]};
  return {snapshot:{assignment:a,manifest,submissions:submissions.slice(0,2)},draft,observations,manifest};
}

test('entirely correct homework survives an empty PDF selection',()=>{
  const {snapshot,draft}=example();
  const result=previewReview([snapshot],draft);
  assert.equal(result.status,'draft');
  assert.equal(result.rows.length,2);
  assert.ok(result.rows.every(row=>row.observation.status==='CORRECT' && !row.reportCandidate));
});

test('one batch, two daily assignments, independent numbering and missing evidence',()=>{
  const x=example(), y=example(100);
  Object.assign(x.manifest,{mode:'B',practiceDate:'2026-01-02'});
  Object.assign(y.manifest,{mode:'B',practiceDate:'2026-01-03'});
  x.observations.pop();
  y.observations[0].status='CORRECT_ANSWER_WRONG_REASONING';
  x.draft.groups.push(y.draft.groups[0]);
  x.draft.unmatchedEvidenceRefs.push(id(811));
  const result=previewReview([y.snapshot,x.snapshot],x.draft);
  assert.equal(result.rows[1].observation,null);
  assert.deepEqual(result.rows.map(row=>row.reportCandidate),[false,false,true,false]);
  assert.deepEqual(result.unmatchedEvidenceRefs,[id(811)]);
});

test('formula and exercise streams can reuse numbers',()=>{
  const {snapshot,manifest,draft}=example();
  Object.assign(manifest,{mode:'C',practiceDate:'2026-01-02'});
  manifest.leaves[0].stream='formula';
  for (const leaf of manifest.leaves) leaf.part=0;
  assert.equal(previewReview([snapshot],draft).rows.length,2);
});

test('unreadable work and absent solution retain separate statuses without fake attempt',()=>{
  const {snapshot,draft,observations}=example();
  snapshot.submissions.pop();
  snapshot.submissions[0].attempts[0].workState='unreadable';
  observations[0].status='UNREADABLE';
  delete observations[1].attemptId;
  Object.assign(observations[1],{status:'NOT_PRESENTED',evidenceRef:snapshot.assignment.sourceRef});
  const result=previewReview([snapshot],draft);
  assert.equal(result.rows[0].reportCandidate,false);
  assert.equal(result.rows[1].observation.attemptId,undefined);
  assert.equal(snapshot.submissions.length,1);
});

for (const [label,mutate] of Object.entries({
  ownership:x=>x.draft.studentKey=id(999),
  revision:x=>x.draft.groups[0].revision++,
  parent:x=>x.manifest.leaves[0].part=0,
  duplicate:x=>x.manifest.leaves[1].part=1,
  omission:x=>x.manifest.leaves.pop(),
  stream:x=>Object.assign(x.manifest,{mode:'C',practiceDate:'2026-01-02'}),
  calendar:x=>x.manifest.practiceDate='2026-02-29',
  attempt:x=>x.observations[0].attemptId=x.observations[1].attemptId,
  attachment:x=>x.observations[0].evidenceRef=id(999),
  conflict:x=>x.observations.push({...x.observations[0],status:'INCORRECT'}),
  grade:x=>x.observations[0].score=100,
  fakeApproval:x=>x.draft.status='approved',
  unsupported:x=>x.observations[0].status='NOT_SUBMITTED',
  incomplete:x=>x.observations[0].status='INCOMPLETE',
  cancelled:x=>x.snapshot.assignment.state='cancelled'
})) test('reject '+label,()=>{
  const x=example();
  mutate(x);
  assert.throws(()=>previewReview([x.snapshot],x.draft));
});

test('two partial batches and a replay keep both observations without double counting',()=>{
  const {snapshot,draft}=example();
  const second=structuredClone(draft);
  second.batchId=id(777);
  second.groups[0].observations.shift();
  draft.groups[0].observations.pop();
  const queue=reconcileDrafts([snapshot],[draft,second,structuredClone(draft)]);
  assert.equal(queue.status,'draft');
  assert.equal(queue.batchCount,2);
  assert.equal(queue.rows.length,2);
  assert.ok(queue.rows.every(row=>!row.needsResolution && row.groups.length===1));
});

test('same key changed payload fails, contradictory batches remain pending',()=>{
  const {snapshot,draft}=example();
  const second=structuredClone(draft);
  second.groups[0].observations[0].status='INCORRECT';
  assert.throws(()=>reconcileDrafts([snapshot],[draft,second]),/batch id/);
  second.batchId=id(777);
  const {rows}=reconcileDrafts([snapshot],[draft,second]);
  assert.equal(rows[0].needsResolution,true);
  assert.equal(rows[0].groups[0].candidates.length,2);
  assert.equal(rows[1].needsResolution,false);
  assert.equal(rows[1].groups[0].candidates.length,1);
  assert.equal(rows[1].groups[0].candidates[0].batchIds.length,2);
});

test('new attempt is not a contradiction within the previous attempt',()=>{
  const {snapshot,draft}=example();
  const s=structuredClone(snapshot.submissions[0]);
  Object.assign(s,{id:id(701),idempotencyKey:'retry',attachmentRefs:[id(702)]});
  Object.assign(s.attempts[0],{id:id(703),attemptNo:2});
  snapshot.submissions.push(s);
  const second=structuredClone(draft);
  second.batchId=id(777);
  Object.assign(second.groups[0].observations[0],{attemptId:id(703),evidenceRef:id(702)});
  draft.groups[0].observations[0].status='INCORRECT';
  const {rows}=reconcileDrafts([snapshot],[draft,second]);
  assert.equal(rows[0].groups.length,2);
  assert.equal(rows[0].needsResolution,false);
});

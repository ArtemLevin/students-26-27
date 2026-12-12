import test from 'node:test';
import assert from 'node:assert/strict';
import { golden, id } from '../../contracts/homework-analytics-v1/fixtures/golden.mjs';
import { checkPack, previewReview } from './intake.mjs';
import { attachPhoto, confirmReview, recordSubmission } from './reconcile.mjs';
import { summarize } from '../../shared/homework/metrics.mjs';

function pack() {
  const plan = {version:1,studentKey:id(1),checklistId:id(400),subject:'math',mode:'C',days:[]};
  const snapshots = [0,1].map(day=>{
    const {assignment} = golden();
    const practiceDate = '2026-01-0'+(day+2);
    plan.days.push({practiceDate,exercises:2,formulas:1,
      parts:[{stream:'exercise',number:1,count:2}]});
    assignment.id=id(100+day);
    assignment.items=assignment.items.slice(0,4);
    const leaves=assignment.items.map((item,i)=>{
      item.id=id(200+day*10+i);
      return {itemId:item.id,stream:i===3?'formula':'exercise',number:i===2?2:1,
        part:i<2?i+1:0,statement:'Пример'};
    });
    const manifest={version:1,checklistId:plan.checklistId,assignmentId:assignment.id,
      revision:1,mode:'C',practiceDate,leaves};
    return {assignment,manifest};
  });
  return {plan,snapshots};
}

test('two daily streams count exercises and assessed parts separately',()=>{
  const {plan,snapshots}=pack();
  assert.deepEqual(checkPack(plan,snapshots.reverse()),{days:2,exercises:4,formulas:2,units:8});
});

for (const mode of ['A','B']) test('single stream '+mode,()=>{
  const {plan,snapshots}=pack();
  plan.mode=mode;
  if(mode==='A') {
    plan.days.pop();
    snapshots.pop();
    delete plan.days[0].practiceDate;
    delete snapshots[0].manifest.practiceDate;
  }
  for(const d of plan.days) d.formulas=0;
  for(const s of snapshots) {
    s.manifest.mode=mode;
    s.manifest.leaves.pop();
    s.assignment.items.pop();
  }
  assert.equal(checkPack(plan,snapshots).units,3*plan.days.length);
});

for (const [label,edit] of Object.entries({
  missingDay:(p,s)=>s.pop(),
  repeatedDay:(p,s)=>s[1].manifest.practiceDate=s[0].manifest.practiceDate,
  shiftedDay:(p,s)=>s[0].manifest.practiceDate='2026-01-09',
  missingNumber:(p,s)=>s[0].manifest.leaves[2].number=3,
  missingPart:(p,s)=>s[0].manifest.leaves[1].part=3,
  volume:p=>p.days[0].formulas++,
  wrongSubject:p=>p.subject='physics',
  wrongStudent:p=>p.studentKey=id(999),
  wrongChecklist:p=>p.checklistId=id(999),
  duplicatePlan:p=>p.days[0].parts.push({...p.days[0].parts[0],count:3})
})) test('reject pack '+label,()=>{
  const {plan,snapshots}=pack();
  edit(plan,snapshots);
  assert.throws(()=>checkPack(plan,snapshots));
});

function supplement() {
  return {studentKey:id(1),assignmentId:id(2),attemptId:id(40),photo:{
    eventId:id(800),evidenceRef:id(801),receivedAt:'2026-01-05T10:00:00Z',sha256:'a'.repeat(64)}};
}
function correction(snapshot) {
  const prev=snapshot.reviews[0];
  const review={...prev,id:id(900),revision:2,supersedes:prev.id,
    approvedAt:'2026-01-05T12:00:00Z',evidenceRefs:[id(801)],solutionVerdict:'incorrect'};
  delete review.criterionScores;
  return {review,expectedRevision:1,confirmedBy:prev.reviewer};
}

test('upload → supplement → re-review → replay keeps one attempt and old evidence',()=>{
  const before=golden();
  const original=before.submissions[0];
  const event=supplement();
  const updated=attachPhoto(before,event);
  assert.deepEqual(before,golden());
  assert.deepEqual(summarize(updated),summarize(before));
  assert.equal(attachPhoto(updated,event),updated);
  assert.equal(attachPhoto(updated,{...event,photo:{...event.photo,eventId:id(810),evidenceRef:id(811)}}),updated);
  assert.equal(recordSubmission(updated,original),updated);
  const approval=correction(updated);
  const after=confirmReview(updated,approval);
  assert.equal(confirmReview(after,approval),after);
  assert.equal(updated.reviews[0].status,'approved');
  assert.equal(after.reviews[0].status,'superseded');
  assert.equal(summarize(after).solution.value,4/6);
  assert.equal(summarize(after).reviewCoverage.numerator,6);
  assert.deepEqual(summarize(after).punctuality,summarize(before).punctuality);
  assert.throws(()=>confirmReview(after,{...approval,review:{...approval.review,id:id(950)}}));
  assert.throws(()=>confirmReview(after,{...approval,review:{...approval.review,solutionVerdict:'partial'}}));
});

test('one submission with two tasks scopes supplemental evidence to one attempt',()=>{
  const x=golden();
  const second=x.submissions.splice(1,1)[0];
  x.submissions[0].attempts.push(...second.attempts);
  x.submissions[0].attachmentRefs.push(...second.attachmentRefs);
  const updated=attachPhoto(x,supplement());
  const manifest={version:1,checklistId:id(400),assignmentId:id(2),revision:1,mode:'A',
    leaves:x.assignment.items.map(item=>({itemId:item.id,number:item.ordinal,part:0,
      stream:'exercise',statement:item.title}))};
  const obs={itemId:id(10),attemptId:id(40),status:'CORRECT',evidenceRef:id(801),locator:'1'};
  const draft={version:1,batchId:id(500),studentKey:id(1),unmatchedEvidenceRefs:[],
    groups:[{assignmentId:id(2),revision:1,observations:[obs]}]};
  previewReview([{...updated,manifest}],draft);
  Object.assign(obs,{itemId:id(11),attemptId:id(41)});
  assert.throws(()=>previewReview([{...updated,manifest}],draft));
});

test('later work is a new attempt and never retroactively on time',()=>{
  const x=golden();
  const s=structuredClone(x.submissions[7]);
  Object.assign(s,{id:id(701),idempotencyKey:'new',submittedAt:'2026-01-05T06:00:00Z',
    receivedAt:'2026-01-05T07:00:00Z',attachmentRefs:[id(704)]});
  Object.assign(s.attempts[0],{id:id(703),attemptNo:2,workState:'completed'});
  const next=recordSubmission(x,s);
  assert.equal(summarize(next).completion.value,.8);
  assert.equal(summarize(next).punctuality.value,.7);
  assert.equal(recordSubmission(next,s),next);
  assert.throws(()=>recordSubmission(next,{...s,id:id(702)}));
});

for (const [label,edit] of Object.entries({
  future:e=>e.photo.receivedAt='2027-01-01T00:00:00Z',
  beforeSubmission:e=>e.photo.receivedAt='2026-01-01T00:00:00Z',
  wrongAttempt:e=>e.attemptId=id(999),
  wrongStudent:e=>e.studentKey=id(999),
  malformedDigest:e=>e.photo.sha256='bad'
})) test('reject photo '+label,()=>{
  const e=supplement();
  edit(e);
  assert.throws(()=>attachPhoto(golden(),e));
});

for(const [label,edit] of Object.entries({
  beforePhoto:c=>c.review.approvedAt='2026-01-05T09:00:00Z',
  otherAttempt:c=>c.review.evidenceRefs=[id(61)],
  reviewer:c=>c.confirmedBy=id(999),
  stale:c=>c.expectedRevision=0,
  wrongParent:c=>c.review.supersedes=id(999)
})) test('reject correction '+label+' atomically',()=>{
  const x=attachPhoto(golden(),supplement());
  const c=correction(x);
  edit(c);
  assert.throws(()=>confirmReview(x,c));
  assert.equal(x.reviews[0].status,'approved');
});

test('same photo event cannot change content or switch target',()=>{
  const event=supplement();
  const x=attachPhoto(golden(),event);
  assert.throws(()=>attachPhoto(x,{...event,attemptId:id(41)}));
  assert.throws(()=>attachPhoto(x,{...event,photo:{...event.photo,sha256:'b'.repeat(64)}}));
  assert.throws(()=>attachPhoto(x,{...event,photo:{...event.photo,eventId:id(890),sha256:'b'.repeat(64)}}));
});

test('stale replay of the first approval cannot undo the second',()=>{
  const x=attachPhoto(golden(),supplement());
  const after=confirmReview(x,correction(x));
  assert.equal(confirmReview(after,{review:x.reviews[0],expectedRevision:0,confirmedBy:id(4)}),after);
  assert.equal(summarize(after).solution.numerator,4);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { golden, id } from '../../contracts/homework-analytics-v1/fixtures/golden.mjs';
import { summarize, scoreMathV1 } from './metrics.mjs';
import { canonicalCode } from './taxonomy.mjs';
import { validateRecord } from '../../pipeline/homework/validate.mjs';

test('RFC golden cohort, distinct answer and derivation',()=>{
  const r = summarize(golden());
  assert.deepEqual(r.completion,{numerator:7,denominator:10,unknown:1,excluded:3,value:0.7});
  assert.deepEqual([r.completionUpper.value,r.attempted.value,r.reviewCoverage.value,
    r.scoreCoverage.value,r.quality.value,r.yield.value],[.8,.8,.75,5/6,.8,4/6]);
  assert.deepEqual([r.accuracy.value,r.solution.value,r.optional,r.excused],[1,5/6,2,1]);
  assert.deepEqual([r.punctuality.value,r.timelyPartial,r.overdueUnknown,r.overdueConfirmed],[.7,1,1,2]);
});

test('rubric weights, explicit zero, unknown, inapplicable',()=>{
  const c = golden().reviews[0].criterionScores;
  c.method.score = 0;
  assert.equal(scoreMathV1(c),70);
  c.presentation.score = 'na';
  assert.equal(scoreMathV1(c),6000/90);
  c.answer.score = 'unknown';
  assert.equal(scoreMathV1(c),null);
  for (const criterion of Object.values(c)) criterion.score = 0;
  assert.equal(scoreMathV1(c),0);
});

test('no recorded work, no due date, empty required cohort',()=>{
  const x = golden();
  x.submissions = [];
  x.reviews = [];
  delete x.assignment.dueAt;
  const r = summarize(x);
  assert.deepEqual([r.quality.value,r.reviewCoverage.value,r.punctuality.value,r.yield.value],
    [null,null,null,null]);
  assert.equal(r.completion.unknown,10);
  assert.equal(r.overdueUnknown,0);
  x.assignment.items.forEach(item=>item.obligation='optional');
  assert.equal(summarize(x).completion.value,null);
});

test('cutoff equality, timestamp uncertainty and unreadable work',()=>{
  const x = golden();
  x.asOf = x.assignment.dueAt;
  x.reviews = [];
  for (const s of x.submissions) s.receivedAt=x.asOf;
  delete x.submissions[0].submittedAt;
  x.submissions[1].attempts[0].workState='unreadable';
  const r=summarize(x);
  assert.deepEqual([r.punctuality.numerator,r.punctuality.unknown,r.overdueUnknown],[5,3,0]);
});

test('late retry does not change initial quality or deadline outcome',()=>{
  const x=golden();
  const s=structuredClone(x.submissions[7]);
  Object.assign(s,{id:id(101),idempotencyKey:'retry',submittedAt:'2026-01-05T05:00:00Z',
    receivedAt:'2026-01-05T05:00:00Z'});
  Object.assign(s.attempts[0],{id:id(102),attemptNo:2,workState:'completed'});
  x.submissions.unshift(s);
  x.reviews.push({...x.reviews[0],id:id(103),attemptId:id(102),evidenceRefs:s.attachmentRefs});
  assert.equal(summarize(x).quality.value,.8);
  const r=summarize(x,'latest-approved');
  assert.deepEqual([r.quality.value,r.completion.value,r.punctuality.value],[5/6,.8,.7]);
});

test('draft does not replace approval, revision counts once even in reverse order',()=>{
  const x=golden();
  const prev=x.reviews[0];
  const next={...prev,id:id(100),supersedes:prev.id,revision:2,status:'draft',answerVerdict:'incorrect'};
  delete next.approvedAt;
  x.reviews.unshift(next);
  assert.deepEqual(summarize(x),summarize(golden()));
  prev.status='superseded';
  Object.assign(next,{status:'approved',approvedAt:prev.approvedAt});
  assert.equal(summarize(x).accuracy.value,5/6);
});

test('permutations, extra photos and repeated calculations leave results invariant',()=>{
  for (let i=0;i<10;i++) {
    const x=golden();
    x.assignment.items.push(...x.assignment.items.splice(0,i));
    x.submissions.reverse();
    x.submissions[0].attachmentRefs.push(id(200+i));
    x.reviews.reverse();
    const before=structuredClone(x);
    assert.deepEqual(summarize(x),summarize(golden()));
    assert.deepEqual(x,before);
  }
});

test('remediation needs evidence and assignment',()=>{
  const r={id:id(1),studentKey:id(2),errorOccurrenceRefs:[id(3)],assignedItemRefs:[id(4)],
    targetCompetency:'demo',status:'resolved',followupEvidenceRefs:[],reviewDecision:'verified'};
  assert.throws(()=>validateRecord('remediation',r));
  r.followupEvidenceRefs.push(id(5));
  validateRecord('remediation',r);
  assert.equal(canonicalCode('ALG-01'),'ALG-SIGN');
  assert.throws(()=>canonicalCode('ALG-01',2));
});

for (const [label, mutate] of Object.entries({
  ownership:x=>x.reviews[0].studentKey=id(999),
  orphan:x=>x.submissions[0].attempts[0].itemId=id(999),
  upload:x=>x.submissions.push({...x.submissions[0],id:id(999)}),
  duplicate:x=>x.assignment.items[0].id=x.assignment.items[1].id,
  mixedRubric:x=>x.reviews[0].rubricVersion='math-v2',
  chronology:x=>x.assignment.dueAt='2025-01-01T00:00:00Z',
  calendar:x=>x.assignment.dueAt='2026-02-30T00:00:00Z',
  offset:x=>x.submissions[0].submittedAt='2026-01-04T09:00:00',
  future:x=>x.reviews[0].approvedAt='2027-01-01T00:00:00Z',
  aid:x=>x.submissions[0].attempts[0].aidLevel='hint',
  anchor:x=>x.reviews[0].criterionScores.answer.score=-1,
  taxonomy:x=>x.reviews[5].errors[0].taxonomyCode='constructor',
  duplicateError:x=>x.reviews[5].errors.push({...x.reviews[5].errors[0],id:id(999),dedupeKey:'other'}),
  evidence:x=>x.reviews[0].evidenceRefs=[],
  unconfirmed:x=>x.reviews[0].status='draft',
  extra:x=>x.assignment.privatePath='/example',
  revision:x=>x.reviews.push({...x.reviews[0],revision:2,id:id(999),supersedes:x.reviews[0].id}),
  attempt:x=>x.submissions[0].attempts[0].attemptNo=2
})) test('reject '+label,()=>{
  const x=golden();
  mutate(x);
  assert.throws(()=>summarize(x));
});

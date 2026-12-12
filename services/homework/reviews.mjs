import { randomUUID } from 'node:crypto';
import { previewReview } from '../../pipeline/homework/intake.mjs';
import { validateRecord,time } from '../../pipeline/homework/validate.mjs';
import { summarize,scoreMathV1 } from '../../shared/homework/metrics.mjs';
import { sha256 } from './registration.mjs';

function check(condition, reason) {
  if (!condition) throw Error('HAOS review: '+reason);
}

function fields(data, keys) {
  check(data && typeof data==='object' && !Array.isArray(data) &&
    Object.keys(data).every(k=>keys.includes(k)), 'unexpected field');
}

const solutions = {
  CORRECT:['correct'], CORRECT_WITH_MINOR_NOTATION:['correct'],
  CORRECT_ANSWER_WRONG_REASONING:['incorrect','partial'],
  INCORRECT:['incorrect'], PARTIALLY_CORRECT:['partial'],
  INCOMPLETE:['partial','incorrect'], MISSING_REQUIRED_ELEMENT:['partial','incorrect']
};

function validateSuggestion(obs,decision) {
  const {answerVerdict,solutionVerdict,criterionScores,errors=[]}=decision;
  validateRecord('assessment',{answerVerdict,solutionVerdict,errors,
    ...(criterionScores!==undefined && {criterionScores})});
  check(errors.every(e=>e.evidenceRef===obs.evidenceRef),'evidence conflict');
  check(solutionVerdict==='correct' || scoreMathV1(criterionScores)!==100,'inconsistent score');
  check(solutions[obs.status]?.includes(solutionVerdict),'solution conflict');
  if (obs.status==='CORRECT_ANSWER_WRONG_REASONING')
    check(answerVerdict==='correct','answer conflict');
  if (solutionVerdict==='correct')
    check(['correct','not_applicable'].includes(answerVerdict),'answer conflict');
}

// No conversion of a missing page into a grade. Verdict and rubric are distinct.
function buildReview(row,decision,teacherKey,approvedAt,snapshot) {
  fields(decision,['itemId','mathChecked','answerVerdict','solutionVerdict','criterionScores',
    'errors','resolution']);
  check(decision.mathChecked===true,'mathematical recheck required');
  const {observation:obs}=row;
  const {answerVerdict,solutionVerdict,criterionScores,errors=[]}=decision;
  validateSuggestion(obs,decision);
  const history=snapshot.reviews.filter(r=>r.attemptId===obs.attemptId);
  const last=history.find(r=>r.revision===history.length);
  const review={id:randomUUID(),studentKey:snapshot.assignment.studentKey,
    assignmentId:row.assignmentId,attemptId:obs.attemptId,revision:history.length+1,
    ...(last && {supersedes:last.id}),rubricVersion:'math-v1',status:'approved',
    answerVerdict,solutionVerdict,reviewer:teacherKey,approvedAt,
    evidenceRefs:[obs.evidenceRef],errors,...(criterionScores!==undefined && {criterionScores})};
  validateRecord('review',review);
  return review;
}

function revision(snapshot,attemptId) {
  return snapshot.reviews.filter(r=>r.attemptId===attemptId).length;
}

// Dependencies are supplied by the store so an entire selection uses one SQLite transaction.
export function reviewInbox({db,loadAssignment,read,append,encode,write}) {
  // New photos invalidate only the matching unapproved attempt.
  function evidenceHash(snapshot,attemptId) {
    for (const submission of snapshot.submissions) {
      const attempt=submission.attempts.find(a=>a.id===attemptId);
      if (attempt) return sha256(encode({attempt,refs:submission.attachmentRefs}));
    }
    return sha256('no-attempt');
  }

  function source(batchId) {
    const row=db.prepare('SELECT * FROM review_batches WHERE batch_id=?').get(batchId);
    check(row && sha256(row.source)===row.fingerprint,'unknown or damaged batch');
    return {...row,...JSON.parse(row.source)};
  }

  function match(draft,teacherKey) {
    validateRecord('review-draft',draft);
    check(draft.groups.length>0,'issued assignment required');
    const snapshots=draft.groups.map(group=>loadAssignment(group.assignmentId));
    check(snapshots.every(s=>s.assignment.createdBy===teacherKey),'teacher mismatch');
    return previewReview(snapshots,draft);
  }

  function inspect(batchId) {
    const batch=source(batchId);
    const candidates=db.prepare(`SELECT c.*,d.event_id FROM review_candidates c
      LEFT JOIN review_decisions d USING(batch_id,item_id) WHERE c.batch_id=?`).all(batchId);
    const byItem=new Map(candidates.map(c=>[c.item_id,c]));
    const snapshots=new Map(batch.draft.groups.map(g=>[g.assignmentId,read(g.assignmentId).snapshot]));
    const rows=match(batch.draft,batch.teacher_key).rows.map(row=>{
      const {observation:obs}=row;
      if (!obs) return {...row,state:'unknown'};
      const c=byItem.get(row.itemId);
      check(c && c.assignment_id===row.assignmentId && c.status===obs.status &&
        c.attempt_id===(obs.attemptId ?? null),'observation mismatch');
      let state='pending';
      if (c.event_id) state='approved';
      else if (!solutions[obs.status] || ['cancelled','excused'].includes(row.obligation))
        state='clarify';
      else if (revision(snapshots.get(row.assignmentId),obs.attemptId)!==c.initial_revision ||
        evidenceHash(snapshots.get(row.assignmentId),obs.attemptId)!==c.evidence_hash)
        state='stale';
      else if (db.prepare(`SELECT 1 FROM review_candidates
        WHERE assignment_id=? AND attempt_id=? AND initial_revision=? AND evidence_hash=?
          AND (status<>? OR suggestion_hash<>?) LIMIT 1`)
        .get(row.assignmentId,obs.attemptId,c.initial_revision,c.evidence_hash,obs.status,c.suggestion_hash)) state='conflict';
      return {...row,state,expectedRevision:c.initial_revision,
        proposal:batch.proposals.find(p=>p.itemId===row.itemId) ?? null};
    });
    return {batchId,fingerprint:batch.fingerprint,rows,
      unmatchedEvidenceRefs:batch.draft.unmatchedEvidenceRefs};
  }

  function ingest(input,dryRun=false) {
    fields(input,['teacherKey','draft','proposals']);
    const {teacherKey,draft,proposals=[]}=input;
    const {rows}=match(draft,teacherKey);
    check(Array.isArray(proposals) && new Set(proposals.map(p=>p.itemId)).size===proposals.length,
      'duplicate proposal');
    for (const proposal of proposals) {
      fields(proposal,['itemId','answerVerdict','solutionVerdict','criterionScores','errors']);
      const row=rows.find(r=>r.itemId===proposal.itemId);
      check(row?.observation && solutions[row.observation.status],'unavailable proposal');
      // Validate suggested verdicts and rubric before storing the draft. No approval is written.
      validateSuggestion(row.observation,proposal);
    }
    const json=encode({draft,proposals}), fingerprint=sha256(json);
    const existing=db.prepare('SELECT * FROM review_batches WHERE batch_id=?').get(draft.batchId);
    if (existing) {
      check(existing.teacher_key===teacherKey && existing.source===json,'batch id conflict');
      return {...inspect(draft.batchId),changed:false};
    }
    if (dryRun) return {batchId:draft.batchId,fingerprint,
      rows:rows.map(row=>({...row,proposal:proposals.find(p=>p.itemId===row.itemId) ?? null})),
      unmatchedEvidenceRefs:draft.unmatchedEvidenceRefs,changed:false};
    db.prepare('INSERT INTO review_batches VALUES(?,?,?,?,?)')
      .run(draft.batchId,draft.studentKey,teacherKey,fingerprint,json);
    for (const {assignmentId,itemId,observation:obs} of rows) {
      if (!obs) continue;
      const {snapshot}=read(assignmentId);
      const n=revision(snapshot,obs.attemptId);
      const proposal=proposals.find(p=>p.itemId===itemId);
      db.prepare('INSERT INTO review_candidates VALUES(?,?,?,?,?,?,?,?)')
        .run(draft.batchId,assignmentId,itemId,obs.attemptId ?? null,evidenceHash(snapshot,obs.attemptId),
          proposal ? sha256(encode(proposal)) : null,n,obs.status);
    }
    return {...inspect(draft.batchId),changed:true};
  }

  function approve(input) {
    fields(input,['batchId','teacherKey','fingerprint','approvedAt','decisions']);
    const {batchId,teacherKey,fingerprint,approvedAt,decisions}=input;
    const batch=source(batchId);
    check(batch.teacher_key===teacherKey && fingerprint===batch.fingerprint,'approval identity');
    check(time(approvedAt)<=Date.now(),'future approval');
    check(Array.isArray(decisions) && decisions.length &&
      new Set(decisions.map(d=>d.itemId)).size===decisions.length,'empty or duplicate selection');
    const rows=new Map(inspect(batchId).rows.map(r=>[r.itemId,r]));
    const touched=new Set();
    let changed=0;
    for (const decision of decisions) {
      const row=rows.get(decision.itemId);
      check(row && ['pending','approved','conflict'].includes(row.state),'unavailable or stale observation');
      const {assignmentId,itemId}=row;
      touched.add(assignmentId);
      const encoded=encode({teacherKey,approvedAt,decision});
      if (row.state==='approved') {
        const old=db.prepare('SELECT decision FROM review_decisions WHERE batch_id=? AND item_id=?')
          .get(batchId,itemId);
        check(old.decision===encoded,'decision conflict');
        continue;
      }
      if (row.state==='conflict' || decision.resolution!==undefined)
        check(typeof decision.resolution==='string' && decision.resolution.trim() &&
          decision.resolution.length<=512,'resolution required');
      const {version,snapshot}=read(assignmentId);
      let assessment=decision;
      if (decision.useProposal===true) {
        fields(decision,['itemId','mathChecked','useProposal','resolution']);
        check(row.proposal,'missing proposal');
        assessment={...row.proposal,mathChecked:decision.mathChecked,resolution:decision.resolution};
      }
      const review=buildReview(row,assessment,teacherKey,approvedAt,snapshot);
      const eventId=randomUUID();
      append({kind:'approve',eventId,actor:teacherKey,at:approvedAt,assignmentId,
        expectedVersion:version,payload:{review,expectedRevision:row.expectedRevision,confirmedBy:teacherKey}});
      db.prepare('INSERT INTO review_decisions VALUES(?,?,?,?)').run(batchId,itemId,eventId,encoded);
      changed++;
    }
    // Return only committed candidates' assignments. No materialized score can become stale.
    return {changed,metrics:[...touched].map(id=>summarize(read(id).snapshot))};
  }

  return {
    preview:input=>ingest(input,true),
    importDraft:input=>write(()=>ingest(input)),
    inspect,approve:input=>write(()=>approve(input))
  };
}

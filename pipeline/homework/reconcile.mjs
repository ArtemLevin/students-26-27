import { isDeepStrictEqual } from 'node:util';
import { previewReview } from './intake.mjs';
import { validateRecord, validateSnapshot } from './validate.mjs';

function requireChange(condition, reason) {
  if (!condition) throw Error('HAOS reconciliation conflict: ' + reason);
}

// Apply to a detached copy. A rejected operation cannot change the prior snapshot.
function change(snapshot, edit) {
  validateSnapshot(snapshot);
  const next = structuredClone(snapshot);
  if (!edit(next)) return snapshot;
  validateSnapshot(next);
  return next;
}

export function recordSubmission(snapshot, submission) {
  validateRecord('submission', submission);
  return change(snapshot, next => {
    const old = next.submissions.find(s => s.source === submission.source &&
      s.idempotencyKey === submission.idempotencyKey);
    if (old) {
      // The original upload is immutable. Supplements may have arrived since.
      const original = structuredClone(old);
      for (const attempt of original.attempts) delete attempt.supplements;
      requireChange(isDeepStrictEqual(original,submission), 'import key');
      return false;
    }
    requireChange(!submission.attempts.some(a => a.supplements), 'embedded supplement');
    next.submissions.push(structuredClone(submission));
    return true;
  });
}

// The private evidence store supplies the digest and opaque reference. Only
// supporting photos of the same work qualify. Newly solved work uses recordSubmission.
export function attachPhoto(snapshot, {studentKey, assignmentId, attemptId, photo}) {
  return change(snapshot, next => {
    requireChange(studentKey === next.assignment.studentKey &&
      assignmentId === next.assignment.id, 'ownership');
    const attempts = next.submissions.flatMap(s => s.attempts);
    const target = attempts.find(a => a.id === attemptId);
    requireChange(target && photo, 'attempt');
    for (const a of attempts) {
      for (const known of a.supplements ?? []) {
        if (known.eventId === photo.eventId) {
          requireChange(a === target && isDeepStrictEqual(known,photo), 'event id');
          return false;
        }
        requireChange(known.evidenceRef !== photo.evidenceRef ||
          known.sha256 === photo.sha256, 'evidence digest');
      }
    }
    const original = next.submissions.find(s => s.attempts.includes(target));
    if (original.attachmentRefs.includes(photo.evidenceRef)) return false;
    const updated = structuredClone(original);
    const attempt = updated.attempts.find(a => a.id === attemptId);
    (attempt.supplements ??= []).push(structuredClone(photo));
    validateRecord('submission', updated);
    if (target.supplements?.some(p => p.sha256 === photo.sha256)) return false;
    next.submissions[next.submissions.indexOf(original)] = updated;
    return true;
  });
}

// Called only after the teacher confirms a complete mathematical review.
// A draft observation alone can never become an approval through this API.
export function confirmReview(snapshot, {review, expectedRevision, confirmedBy}) {
  validateRecord('review',review);
  requireChange(Number.isSafeInteger(expectedRevision) && expectedRevision >= 0, 'expected revision');
  requireChange(review.status === 'approved' && confirmedBy === review.reviewer &&
    review.revision === expectedRevision + 1, 'approval');
  return change(snapshot, next => {
    const existing = next.reviews.find(r => r.id === review.id);
    if (existing) {
      const original = {...existing, status:'approved'};
      requireChange(['approved','superseded'].includes(existing.status) &&
        isDeepStrictEqual(original,review), 'review id');
      return false;
    }
    const history = next.reviews.filter(r => r.attemptId === review.attemptId);
    requireChange(history.length === expectedRevision, 'stale revision');
    const active = history.find(r => r.status === 'approved');
    if (active) active.status = 'superseded';
    next.reviews.push(structuredClone(review));
    return true;
  });
}

// Rebuild a draft queue from immutable batches. This is separate from the
// approved review history: a missing observation cannot revoke a prior review.
export function reconcileDrafts(snapshots, batches) {
  const seen = new Map();
  const byItem = new Map();
  const unmatched = new Set();
  for (const draft of batches) {
    const prior = seen.get(draft.batchId);
    if (prior) {
      requireChange(isDeepStrictEqual(prior,draft), 'batch id');
      continue;
    }
    const preview = previewReview(snapshots,draft);
    seen.set(draft.batchId,draft);
    for (const ref of preview.unmatchedEvidenceRefs) unmatched.add(ref);
    for (const {assignmentId,itemId,obligation,observation} of preview.rows) {
      if (!byItem.has(itemId)) byItem.set(itemId,{assignmentId,itemId,obligation,attempts:new Map()});
      if (!observation) continue;
      const {attempts} = byItem.get(itemId);
      const key = observation.attemptId ?? null;
      if (!attempts.has(key)) attempts.set(key,[]);
      const candidates = attempts.get(key);
      // Keep all independent evidence, including conflicting observations.
      let candidate = candidates.find(c => isDeepStrictEqual(c.observation,observation));
      if (!candidate) {
        candidate = {observation:structuredClone(observation),batchIds:[]};
        candidates.push(candidate);
      }
      candidate.batchIds.push(draft.batchId);
    }
  }
  const rows = [];
  for (const {assignmentId,itemId,obligation,attempts} of byItem.values()) {
    const groups = Array.from(attempts,([attemptId,candidates])=>({
      attemptId, candidates,
      conflict:new Set(candidates.map(c=>c.observation.status)).size > 1
    }));
    rows.push({assignmentId,itemId,obligation,groups,
      needsResolution:groups.some(g=>g.conflict) || (attempts.has(null) && attempts.size>1)});
  }
  return {status:'draft',batchCount:seen.size,rows,unmatchedEvidenceRefs:[...unmatched]};
}

import { evidenceTimes, time, validateRecord } from './validate.mjs';

function requireMatch(condition, field) {
  if (!condition) throw new Error('HAOS intake conflict: ' + field);
}

// Each scheduled day has its own assignment and optional deadline.
// Display numbers may restart between days and between streams.
export function checkManifest(assignment, manifest) {
  validateRecord('assignment', assignment);
  validateRecord('checklist', manifest);
  requireMatch(assignment.id === manifest.assignmentId &&
    assignment.revision === manifest.revision, 'assignment revision');
  if (manifest.practiceDate) time(manifest.practiceDate + 'T00:00:00Z');
  requireMatch(manifest.mode === 'A' || manifest.practiceDate, 'practice date');

  const pending = new Set(assignment.items.map(item => item.id));
  requireMatch(pending.size === assignment.items.length, 'duplicate item');
  const streams = new Set();
  const parts = new Map();
  for (const leaf of manifest.leaves) {
    requireMatch(pending.delete(leaf.itemId), 'unknown or repeated leaf');
    streams.add(leaf.stream);
    const key = leaf.stream + '/' + leaf.number;
    const siblings = parts.get(key) ?? new Set();
    requireMatch(!siblings.has(leaf.part) && !siblings.has(0) &&
      (leaf.part !== 0 || !siblings.size), 'overlapping task and parts');
    siblings.add(leaf.part);
    parts.set(key, siblings);
  }
  requireMatch(!pending.size, 'missing leaf');
  requireMatch(manifest.mode === 'C' ? streams.size === 2 :
    streams.size === 1 && streams.has('exercise'), 'streams');
}

const excludedFromReport = new Set(['CORRECT', 'CORRECT_WITH_MINOR_NOTATION', 'UNREADABLE']);

// No inferred grades, submission timestamps or attempts. The caller supplies
// trusted snapshots and attempt identities from the private register.
export function previewReview(snapshots, draft) {
  validateRecord('review-draft', draft);
  requireMatch(draft.groups.length || draft.unmatchedEvidenceRefs.length, 'empty draft');
  const register = new Map();
  const attempts = new Map();
  const items = new Set();
  for (const {assignment, manifest, submissions} of snapshots) {
    checkManifest(assignment, manifest);
    requireMatch(assignment.studentKey === draft.studentKey &&
      !register.has(assignment.id), 'student or duplicate assignment');
    register.set(assignment.id, assignment);
    const current = new Set();
    for (const item of assignment.items) {
      requireMatch(!items.has(item.id), 'item collision');
      current.add(item.id);
      items.add(item.id);
    }
    for (const submission of submissions) {
      validateRecord('submission', submission);
      requireMatch(submission.studentKey === draft.studentKey &&
        submission.assignmentId === assignment.id, 'submission ownership');
      for (const attempt of submission.attempts) {
        requireMatch(current.has(attempt.itemId) && !attempts.has(attempt.id), 'attempt');
        attempts.set(attempt.id, {attempt, refs:evidenceTimes(submission,attempt)});
      }
    }
  }

  const seen = new Set();
  const rows = [];
  for (const group of draft.groups) {
    const a = register.get(group.assignmentId);
    requireMatch(a && a.revision === group.revision && !seen.has(a.id) &&
      ['active','closed'].includes(a.state), 'unknown, stale or repeated group');
    seen.add(a.id);
    const observations = new Map();
    for (const obs of group.observations) {
      // An absent page may only be anchored to the checklist itself.
      // Never manufacture a submission merely to represent missing evidence.
      if (obs.status === 'NOT_PRESENTED' && !obs.attemptId) {
        requireMatch(obs.evidenceRef === a.sourceRef && !observations.has(obs.itemId), 'source');
        observations.set(obs.itemId, obs);
        continue;
      }
      const match = attempts.get(obs.attemptId);
      requireMatch(match && match.attempt.itemId === obs.itemId &&
        match.refs.has(obs.evidenceRef) && !observations.has(obs.itemId), 'observation');
      const work = match.attempt.workState;
      if (obs.status === 'UNREADABLE') requireMatch(work === 'unreadable', 'readability');
      else if (obs.status === 'NOT_PRESENTED')
        requireMatch(['unknown','not_attempted_confirmed'].includes(work), 'absence');
      else if (obs.status === 'INCOMPLETE') requireMatch(work === 'attempted_partial', 'partial');
      else if (['CORRECT','CORRECT_WITH_MINOR_NOTATION'].includes(obs.status))
        requireMatch(work === 'completed', 'completion');
      else requireMatch(['completed','attempted_partial'].includes(work), 'work state');
      observations.set(obs.itemId, obs);
    }
    for (const item of a.items) {
      const obs = observations.get(item.id);
      observations.delete(item.id);
      rows.push({assignmentId:a.id, itemId:item.id, obligation:item.obligation,
        observation:obs ?? null, reportCandidate:Boolean(obs && !excludedFromReport.has(obs.status))});
    }
    requireMatch(!observations.size, 'item from different group');
  }
  return {status:'draft', rows, unmatchedEvidenceRefs:draft.unmatchedEvidenceRefs};
}

// Compare with an independent plan captured before generation. Count top-level
// exercises first, then verify every numbered part within each stream.
export function checkPack(plan, snapshots) {
  validateRecord('checklist-plan', plan);
  requireMatch(plan.days.length === snapshots.length &&
    (plan.mode !== 'A' || snapshots.length === 1), 'day count');
  const expected = new Map();
  for (const day of plan.days) {
    requireMatch(!expected.has(day.practiceDate) && day.exercises > 0 &&
      (plan.mode === 'C') === (day.formulas > 0), 'day definition');
    expected.set(day.practiceDate, day);
  }
  const ids = new Set();
  const totals = {days:snapshots.length, exercises:0, formulas:0, units:0};
  for (const {assignment:a, manifest:m} of snapshots) {
    checkManifest(a,m);
    requireMatch(a.studentKey === plan.studentKey && a.subject === plan.subject &&
      m.checklistId === plan.checklistId && m.mode === plan.mode, 'pack identity');
    for (const {id} of [a, ...a.items]) {
      requireMatch(!ids.has(id), 'reused id');
      ids.add(id);
    }
    const day = expected.get(m.practiceDate);
    requireMatch(day, 'unexpected or repeated date');
    expected.delete(m.practiceDate);
    const counts = {exercise:day.exercises, formula:day.formulas};
    const split = new Map();
    let units = day.exercises + day.formulas;
    for (const {stream,number,count} of day.parts) {
      const key = stream + '/' + number;
      requireMatch(number <= counts[stream] && !split.has(key), 'part plan');
      split.set(key,count);
      units += count - 1;
    }
    // checkManifest already guarantees uniqueness. Range + cardinality
    // proves completeness without expanding untrusted counts into arrays.
    requireMatch(m.leaves.length === units, 'unit count');
    for (const {stream,number,part} of m.leaves) {
      const max = split.get(stream + '/' + number);
      requireMatch(number <= counts[stream] &&
        (max ? part > 0 && part <= max : part === 0), 'number or part');
    }
    totals.exercises += day.exercises;
    totals.formulas += day.formulas;
    totals.units += units;
  }
  return totals;
}

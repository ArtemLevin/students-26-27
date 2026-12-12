import { readFileSync } from 'node:fs';
import { canonicalCode } from '../../shared/homework/taxonomy.mjs';

const schemas = new Map(['assignment','submission','review','remediation','aggregate','checklist','review-draft','checklist-plan'].map(name =>
  [name, JSON.parse(readFileSync(new URL(
    '../../contracts/homework-analytics-v1/' + name + '.schema.json', import.meta.url
  )))]
));

// Draft suggestions share the rubric and verdict definitions with confirmed reviews.
// Workflow, identity, reviewer and timestamp are always assigned by the private store.
const reviewFields = schemas.get('review').properties;
schemas.set('assessment',{
  type:'object',additionalProperties:false,required:['answerVerdict','solutionVerdict','errors'],
  properties:Object.fromEntries(['answerVerdict','solutionVerdict','criterionScores','errors']
    .map(key=>[key,reviewFields[key]]))
});

function check(valid, field) {
  if (!valid) throw new Error('Invalid HAOS field: ' + field);
}

export function time(value) {
  const match = typeof value === 'string' &&
    /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  check(match && Number.isFinite(Date.parse(value)) &&
    new Date(match[1]).toISOString().startsWith(match[1]), 'date-time');
  return Date.parse(value);
}

// Closed subset used by the five bundled schemas. Reject new keywords until supported.
const keywords = new Set('$schema type required properties additionalProperties items minItems uniqueItems minimum maximum enum const format pattern maxLength'.split(' '));
function validate(schema, data, path) {
  check(schema && Object.keys(schema).every(k => keywords.has(k)), 'schema');
  if (schema.enum) check(schema.enum.includes(data), path);
  if ('const' in schema) check(schema.const === data, path);
  if (!schema.type) return;
  const types = [schema.type].flat();
  if (data === null && types.includes('null')) return;
  switch (types[0]) {
    case 'object':
      check(data && typeof data === 'object' && !Array.isArray(data), path);
      for (const k of schema.required) check(Object.hasOwn(data,k), path + '.' + k);
      for (const [k,v] of Object.entries(data)) {
        check(Object.hasOwn(schema.properties,k), path);
        validate(schema.properties[k], v, path + '.' + k);
      }
      break;
    case 'array':
      check(Array.isArray(data) && data.length >= schema.minItems, path);
      check(new Set(data.map(v => JSON.stringify(v))).size === data.length, path);
      for (const v of data) validate(schema.items, v, path + '[]');
      break;
    case 'string':
      check(typeof data === 'string', path);
      if (schema.pattern) check(new RegExp(schema.pattern).test(data), path);
      if (schema.maxLength) check([...data].length <= schema.maxLength, path);
      if (schema.format === 'date-time') time(data);
      else if (schema.format) check(schema.format === 'uuid' &&
        /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(data), path);
      break;
    case 'integer':
    case 'number':
      check((types[0] === 'integer' ? Number.isSafeInteger(data) : Number.isFinite(data)) &&
        data >= schema.minimum && data <= (schema.maximum ?? Infinity), path);
      break;
    case 'boolean': check(typeof data === 'boolean', path); break;
    default: throw Error('Unsupported HAOS type');
  }
}

export function validateRecord(name, data) {
  const schema = schemas.get(name);
  // Only private preparation accepts an assignment without an issue timestamp.
  if (name === 'assignment' && data?.state === 'draft' && !Object.hasOwn(data,'issuedAt'))
    validate({...schema,required:schema.required.filter(key=>key!=='issuedAt')},data,name);
  else validate(schema, data, name);
  if (name === 'assessment') for (const e of data.errors) canonicalCode(e.taxonomyCode);
  if (name === 'assignment') {
    new Intl.DateTimeFormat('en', {timeZone:data.timezone});
    check(!data.dueAt || data.state === 'draft' || time(data.dueAt) >= time(data.issuedAt), 'dueAt');
    check(data.state !== 'cancelled' || data.reason, 'reason');
    const ordinals = new Set();
    for (const item of data.items) {
      check(!ordinals.has(item.ordinal), 'ordinal');
      ordinals.add(item.ordinal);
      check(['required','optional'].includes(item.obligation) || item.reason, 'reason');
    }
  }
  if (name === 'remediation') {
    check(data.status !== 'resolved' || (data.followupEvidenceRefs.length && data.reviewDecision), 'resolution');
    check(['open','waived'].includes(data.status) || data.assignedItemRefs.length, 'assignedItemRefs');
  }
  if (name === 'aggregate') {
    for (const r of Object.values(data)) {
      if (typeof r === 'object') check(r.numerator <= r.denominator &&
        r.value === (r.denominator ? r.numerator / r.denominator : null), 'ratio');
    }
  }
  return data;
}

// Supplemental evidence belongs only to its attempt, even for a multi-task photo set.
export function evidenceTimes(submission, attempt, cutoff = Infinity) {
  const received = time(submission.receivedAt);
  const refs = new Map(submission.attachmentRefs.map(ref => [ref, received]));
  const hashes = new Set();
  for (const photo of attempt.supplements ?? []) {
    const at = time(photo.receivedAt);
    check(at >= received && at <= cutoff && !refs.has(photo.evidenceRef) &&
      !hashes.has(photo.sha256), 'supplement');
    refs.set(photo.evidenceRef, at);
    hashes.add(photo.sha256);
  }
  return refs;
}

// One current assignment snapshot per call. History reconstruction belongs to persistence.
export function validateSnapshot({assignment, submissions, reviews, asOf}) {
  const cutoff = time(asOf);
  const a = validateRecord('assignment', assignment);
  check(time(a.issuedAt) <= cutoff && ['active','closed'].includes(a.state), 'assignment cohort');
  const ids = new Set([a.id]);
  function unique(set, key) {
    check(!set.has(key), 'duplicate');
    set.add(key);
  }
  function linked(name, record) {
    validateRecord(name, record);
    check(record.assignmentId === a.id && record.studentKey === a.studentKey, 'ownership');
    unique(ids, record.id);
  }
  const items = new Map();
  for (const item of a.items) {
    unique(ids, item.id);
    check(item.rubricVersion === 'math-v1', 'rubricVersion');
    items.set(item.id, []);
  }
  const attempts = new Map(), imports = new Set();
  for (const s of submissions) {
    linked('submission',s);
    unique(imports, JSON.stringify([s.source,s.idempotencyKey]));
    const received = time(s.receivedAt);
    check(received <= cutoff && received >= time(a.issuedAt), 'receivedAt');
    if (s.submittedAt) check(time(s.submittedAt) <= received &&
      time(s.submittedAt) >= time(a.issuedAt), 'submittedAt');
    const seen = new Set();
    for (const attempt of s.attempts) {
      unique(ids, attempt.id);
      unique(seen, attempt.itemId);
      check(items.has(attempt.itemId), 'itemId');
      check(attempt.aidLevel === 'unknown' || (attempt.aidReason && attempt.aidEvidence), 'aid');
      for (const photo of attempt.supplements ?? []) unique(ids, photo.eventId);
      const entry = {attempt, submission:s, revisions:[], evidence:evidenceTimes(s, attempt, cutoff)};
      attempts.set(attempt.id,entry);
      items.get(attempt.itemId).push(entry);
    }
  }
  for (const r of reviews) {
    linked('review',r);
    const entry = attempts.get(r.attemptId);
    check(entry && r.rubricVersion === 'math-v1', 'attemptId or rubric');
    const confirmed = ['approved','superseded'].includes(r.status);
    check(confirmed === Boolean(r.approvedAt), 'approvedAt');
    if (confirmed) {
      check(r.evidenceRefs.length && time(r.approvedAt) >= time(entry.submission.receivedAt) &&
        time(r.approvedAt) <= cutoff, 'approval evidence');
      check(r.evidenceRefs.every(ref => entry.evidence.get(ref) <= time(r.approvedAt)), 'evidence ownership or time');
      check(['completed','attempted_partial'].includes(entry.attempt.workState), 'workState');
    }
    const keys = new Set(), locations = new Set();
    for (const e of r.errors) {
      unique(ids,e.id);
      unique(keys,e.dedupeKey);
      unique(locations, JSON.stringify([e.evidenceRef,e.stepLocator,canonicalCode(e.taxonomyCode)]));
      check(r.evidenceRefs.includes(e.evidenceRef), 'evidenceRef');
    }
    entry.revisions.push(r);
  }
  for (const list of items.values()) {
    list.sort((x,y) => x.attempt.attemptNo - y.attempt.attemptNo);
    list.forEach((entry,i) => {
      check(entry.attempt.attemptNo === i+1, 'attemptNo');
      const prev = list[i-1]?.submission;
      if (prev?.submittedAt && entry.submission.submittedAt)
        check(time(prev.submittedAt) <= time(entry.submission.submittedAt), 'attempt order');
      const history = entry.revisions.sort((x,y) => x.revision-y.revision);
      let active;
      for (const [j,r] of history.entries()) {
        check(r.revision === j+1 && r.supersedes === history[j-1]?.id, 'revision');
        if (r.approvedAt) {
          check(!active || (active.status === 'superseded' &&
            time(active.approvedAt) <= time(r.approvedAt)), 'approval order');
          active = r;
        }
      }
      if (active?.status === 'approved') entry.review = active;
    });
  }
  return items;
}

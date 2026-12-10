// Stable dashboard merge gate. Fail closed if scope or an expected job is missing.
import {fileURLToPath} from 'node:url';
import path from 'node:path';

export const HEAVY_JOBS = Object.freeze([
  'production-workflow', 'student-contract', 'atlas-contract', 'dashboard',
  'index-inventory', 'practice', 'practice-coverage', 'stage-04'
]);

export function evaluateMergeGate(needs) {
  const errors = [];
  if (!needs || typeof needs !== 'object' || Array.isArray(needs)) {
    return {ok:false, errors:['missing or invalid needs object']};
  }
  const scope = needs.scope;
  const heavy = scope?.outputs?.heavy;
  const migration = scope?.outputs?.migration_recovery;
  const mode = scope?.outputs?.mode;
  const student = scope?.outputs?.student;
  if (scope?.result !== 'success') errors.push('change scope did not succeed');
  if (!['true','false'].includes(heavy)) errors.push('invalid heavy output');
  if (!['true','false'].includes(migration)) errors.push('invalid migration_recovery output');
  if (migration === 'true' && heavy !== 'true') errors.push('migration recovery requires heavy checks');
  if (!['full','cabinet'].includes(mode)) errors.push('invalid scope mode');
  const scoped = mode === 'cabinet';
  if (scoped && (!/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(student ?? '') ||
      heavy !== 'true' || migration !== 'false')) errors.push('inconsistent cabinet scope');
  if (!scoped && student) errors.push('unexpected cabinet for full scope');
  const cabinet = needs.cabinet?.result;
  if (cabinet !== (scoped ? 'success' : 'skipped')) errors.push('cabinet: ' + (cabinet ?? 'missing'));
  for (const id of HEAVY_JOBS) {
    const actual = needs[id]?.result;
    const allowed = scoped ? ['skipped'] : heavy === 'false' ? ['success','skipped'] : ['success'];
    if (!allowed.includes(actual)) errors.push(id + ': ' + (actual ?? 'missing') + '; expected ' + allowed.join(' or '));
  }
  return {ok:errors.length === 0, errors};
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invoked) {
  try {
    const result = evaluateMergeGate(JSON.parse(process.env.NEEDS_JSON ?? 'null'));
    if (!result.ok) {
      for (const error of result.errors) console.error(error);
      process.exitCode = 1;
    } else console.log('merge gate passed');
  } catch (error) {
    console.error('invalid merge gate input: ' + error.message);
    process.exitCode = 1;
  }
}

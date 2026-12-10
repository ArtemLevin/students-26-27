import { createHash } from 'node:crypto';
import path from 'node:path';

const releaseBranch = /^publication\/([a-z0-9]+(?:_[a-z0-9]+)*)\/(\d{4}-\d{2}-\d{2})-([a-f0-9]{12})-([a-f0-9]{12})$/;
const assets = new Map([
  ['site', ['html', 'css', 'js']],
  ['pdf_docs', ['pdf']],
  ['tex_docs', ['tex']],
  ['images', ['png', 'jpg', 'jpeg', 'webp']],
  ['review_docs', ['pdf', 'tex']]
]);

export function allowedReleaseAsset(relative, date) {
  if (relative === `site/data/practice-publications/${date}.json`) return true;
  const [year, month, day] = date.split('-');
  const filenamePrefix = `${day}.${month}.${year.slice(-2)}`;
  const parts = relative.split('/');
  if (parts.length !== 2) return false;
  const [folder, filename] = parts;
  if (!filename.startsWith(filenamePrefix)) return false;
  const suffix = filename.slice(filenamePrefix.length);
  const match = suffix.match(/^(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?\.([a-z0-9]+)$/);
  return Boolean(match?.[0] === suffix && assets.get(folder)?.includes(match[1]));
}

export function parseReleaseBranch(branch) {
  const match = typeof branch === 'string' && branch.match(releaseBranch);
  if (!match || match[0] !== branch) return null;
  const [, studentId, date, inputPrefix, basePrefix] = match;
  const day = new Date(date + 'T00:00:00Z');
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return null;
  return { studentId, date, inputPrefix, basePrefix };
}

export function allowedContractPaths(contract, date) {
  if (contract.version !== 2) throw new Error('Unsupported student contract');
  const fields = [contract.planning?.state, contract.lessons?.metadataDir,
    contract.lessons?.registry, contract.competencies?.mastery, contract.practice?.config];
  if (fields.some((value, index) => {
    if (index === fields.length - 1 && value === null) return false;
    return typeof value !== 'string' || value.split('/').some(part => !/^[a-zA-Z0-9_.-]+$/.test(part) || part === '.' || part === '..');
  })) throw new Error('Invalid canonical paths');
  const [state, metadata, registry, mastery, practice] = fields;
  const site = path.posix.dirname(registry);
  return new Set([state, registry, mastery, practice, `${metadata}/${date}.lesson.json`,
    `${site}/index.html`, `${site}/dashboard.js`].filter(Boolean));
}

export function qualifyReleaseScope({ branch, actor, allowedActor, baseSha, headSha, parents, message, body,
  intentSource, contract, changedFiles, fileModes }) {
  const reject = reason => ({ eligible: false, reason });
  if (typeof allowedActor !== 'string' || !allowedActor) return reject('release-actor-unconfigured');
  if (typeof actor !== 'string' || actor.toLowerCase() !== allowedActor.toLowerCase()) return reject('release-actor-mismatch');
  const candidate = parseReleaseBranch(branch);
  if (!candidate) return reject('branch-is-not-a-prepared-release');
  const { studentId, date, inputPrefix, basePrefix } = candidate;
  if (baseSha.slice(0, 12) !== basePrefix || parents !== baseSha) return reject('release-is-not-one-commit-on-current-main');
  const [input] = [...message.matchAll(/^Publication input SHA-256: ([a-f0-9]{64})$/gm)];
  if (!input || message.match(/^Publication input SHA-256:/gm)?.length !== 1 || !input[1].startsWith(inputPrefix)) {
    return reject('release-input-digest-mismatch');
  }
  let intent;
  let canonicalPaths;
  try {
    intent = JSON.parse(intentSource);
    canonicalPaths = allowedContractPaths(contract, date);
  } catch {
    return reject('release-intent-or-contract-invalid');
  }
  if (intent?.studentId !== studentId || intent.lessonDate !== date || contract.studentId !== studentId) {
    return reject('release-identity-mismatch');
  }
  const intentHash = createHash('sha256').update(intentSource).digest('hex');
  const claims = [
    `- Reviewed base: \`${baseSha}\``, `- Candidate HEAD: \`${headSha}\``,
    `- Intent SHA-256: \`${intentHash}\``, `- Input SHA-256: \`${input[1]}\``
  ];
  const lines = (body ?? '').split(/\r?\n/);
  if (claims.some(claim => lines.filter(line => line === claim).length !== 1)) return reject('release-pr-metadata-mismatch');

  const studentPrefix = `students/${studentId}/`;
  const intentFile = `pipeline/publication-intents/${studentId}/${date}.json`;
  const scenarios = `scripts/ci/lesson-browser-scenarios/${studentId}/${date}.json`;
  const allowed = file => {
    if (file === intentFile || file === scenarios) return true;
    if (!file.startsWith(studentPrefix)) return false;
    const relative = file.slice(studentPrefix.length);
    return canonicalPaths.has(relative) || allowedReleaseAsset(relative, date);
  };
  if (!changedFiles.length || changedFiles.some(file => !allowed(file) || fileModes.get(file) !== '100644')) {
    return reject('release-contains-out-of-scope-or-non-regular-files');
  }

  return { eligible: true, reason: 'validated-release-shape', studentId, date };
}

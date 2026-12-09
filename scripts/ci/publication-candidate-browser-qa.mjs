import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseReleaseBranch } from './publication-release-scope.mjs';

const shaPattern = /^[a-f0-9]{40}$/;

export function candidateBrowserTarget({ branch, base, head, revision, intents }) {
  const target = parseReleaseBranch(branch);
  if (!target || !shaPattern.test(base ?? '') || !shaPattern.test(head ?? '') ||
      target.basePrefix !== base.slice(0, 12)) {
    throw new Error('Expected the publication branch and its exact PR base and head');
  }
  if (revision !== head + ' ' + base) {
    throw new Error('Browser QA requires the exact candidate commit with the PR base as its only parent');
  }
  const intent = `pipeline/publication-intents/${target.studentId}/${target.date}.json`;
  if (intents.length !== 1 || intents[0] !== intent) {
    throw new Error('Candidate commit must add or update precisely its own reviewed publication intent');
  }
  return { studentId: target.studentId, date: target.date };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
  const target = candidateBrowserTarget({
    branch: process.env.PUBLICATION_PR_BRANCH,
    base: process.env.PUBLICATION_PR_BASE,
    head: process.env.PUBLICATION_PR_HEAD,
    revision: git('rev-list', '--parents', '-1', 'HEAD').trim(),
    intents: git('diff', '--name-only', '--no-renames', '--diff-filter=AM', '-z', 'HEAD^', 'HEAD',
      '--', 'pipeline/publication-intents').split('\0').filter(Boolean)
  });
  execFileSync('git', ['sparse-checkout', 'add', '--', `students/${target.studentId}`], { stdio: 'inherit' });
  execFileSync(process.execPath, ['scripts/ci/lesson-browser-qa.mjs',
    '--student', target.studentId, '--date', target.date, '--require-intent'], { stdio: 'inherit' });
}

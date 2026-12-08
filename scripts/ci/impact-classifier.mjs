import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isCalendarDate } from '../../pipeline/student/contract.mjs';
import { classifyStudentDashboardChanges } from './student-dashboard-scope.mjs';

const schemaVersion = 1;
const shaPattern = /^(?!0{40}$)[a-f0-9]{40}$/i;
const cabinetPattern = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;
const projectNotes = new Set([
  'docs/PUBLICATION_PIPELINE_V3.md',
  'docs/CI_ARTIFACT_INVENTORY.md'
]);
const checks = [
  'dashboard', 'student-contract', 'practice', 'stage-04', 'heatmap',
  'mathml-static', 'mathml-browser', 'lesson-browser',
  'migration-recovery', 'deployment-builder', 'specialized'
];

function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

function nulFields(output) {
  if (!output) return [];
  if (!output.endsWith('\0')) throw new Error('Unterminated Git output');
  return output.slice(0, -1).split('\0');
}

export function parseNameStatus(output) {
  const tokens = nulFields(output);
  const changes = [];
  for (let i = 0; i < tokens.length;) {
    const status = tokens[i++];
    if (!/^(?:[ADMTUXB]|[RC]\d{1,3})$/.test(status)) throw new Error('Unknown Git diff status');
    const paths = tokens.slice(i, i + (/^[RC]/.test(status) ? 2 : 1));
    if (paths.length !== (/^[RC]/.test(status) ? 2 : 1) || paths.some(path => !path)) {
      throw new Error('Incomplete Git diff record');
    }
    i += paths.length;
    changes.push({ status, paths });
  }
  return changes;
}

function sourceRoster(root, revisions) {
  const roster = new Map();
  for (const sha of new Set(revisions)) {
    const files = nulFields(git(root, ['ls-tree', '-r', '-z', '--name-only', sha, '--', 'students/']));
    for (const file of files) {
      const [, id, relative] = file.split('/');
      if (!id || !cabinetPattern.test(id)) continue;
      if (!roster.has(id)) roster.set(id, 'legacy');
      // Identifying v2 here only needs the tracked contract path in either tree.
      if (relative === 'student-contract.json' && file === `students/${id}/student-contract.json`) {
        roster.set(id, 'v2');
      }
    }
  }
  return roster;
}

function lessonDate(file) {
  const name = basename(file);
  const iso = name.match(/^(\d{4}-\d{2}-\d{2})(?=[._-])/);
  const short = name.match(/^(\d{2})([.-])(\d{2})\2(\d{2})(?=[._-])/);
  const date = iso?.[1] ?? (short && `20${short[4]}-${short[3]}-${short[1]}`);
  return isCalendarDate(date) ? date : null;
}

function studentArea(relative) {
  if (relative.startsWith('chemistry/')) return 'chemistry';
  if (/^(?:pdf_docs|tex_docs|review_docs|images)\//.test(relative)) return 'materials';
  if (relative.startsWith('site/data/')) return 'student-data';
  if (relative.startsWith('site/') || relative === 'index.html') return 'student-site';
  if (relative === 'student-contract.json') return 'student-contract';
  return 'student-other';
}

function repositoryArea(file) {
  if (/^(?:\.github\/|scripts\/ci\/)/.test(file)) return 'ci';
  if (/^(?:shared\/|design-system\/)/.test(file)) return 'shared-runtime';
  if (/^(?:contracts\/|pipeline\/schemas\/)/.test(file)) return 'contracts';
  if (file.startsWith('pipeline/migration/')) return 'migration';
  if (/^(?:material_prompts\/|SITE_GENERATION_PROMPT\.md$)/.test(file)) return 'publication-prompts';
  if (/^(?:pipeline\/|scripts\/(?:publish-lesson|student|create-student)\.mjs$)/.test(file)) return 'pipeline';
  if (file.startsWith('deploy/')) return 'deployment';
  return 'unknown';
}

export function classifyImpact({ event, baseSha = null, headSha = null, comparisonBaseSha = null,
  changes = [], roster = new Map(), legacyDashboard = null, fallback = null }) {
  const modules = new Set();
  const students = new Set();
  const lessons = new Map();
  const paths = [...new Set(changes.flatMap(change => change.paths))].sort();
  const reasons = new Set(fallback ? [fallback] : []);
  if (!baseSha || !headSha || !comparisonBaseSha) reasons.add('missing-comparison');
  if (changes.some(change => !/^(?:[AMD]|[RC]\d{1,3})$/.test(change.status))) reasons.add('unclassified-change-type');
  for (const file of paths) {
    if (file.includes('\uFFFD')) reasons.add('undecodable-path');
    if (projectNotes.has(file)) {
      modules.add('publication-documentation');
      continue;
    }
    const match = file.match(/^students\/([^/]+)\/(.+)$/);
    if (!match || !roster.has(match[1])) {
      const area = match ? 'unknown-cabinet' : repositoryArea(file);
      modules.add(area);
      reasons.add(area);
      continue;
    }
    const [, id, relative] = match;
    students.add(id);
    const area = studentArea(relative);
    modules.add(area);
    const date = lessonDate(file);
    if (date) lessons.set(`${id}/${date}`, { student: id, date });
    if (area === 'student-other' || area === 'student-contract' || roster.get(id) === 'legacy') {
      reasons.add(roster.get(id) === 'legacy' ? 'legacy-cabinet' : area);
    }
  }

  const scope = reasons.size ? 'full' : students.size ? 'cabinets' : 'pipeline-notes';
  const skipReasons = {};
  if (scope === 'pipeline-notes') {
    for (const name of checks) {
      if (!['mathml-static', 'mathml-browser', 'specialized'].includes(name)) {
        skipReasons[name] = 'Only publication pipeline notes changed, or the Git diff is empty.';
      }
    }
  }
  // Existing suites keep running in shadow mode. In cabinet scope, retain all
  // check groups pending proof that each can safely narrow its runtime workload.
  const legacyMismatch = legacyDashboard === null ? null : legacyDashboard.heavy !== !skipReasons.dashboard;
  return {
    schemaVersion, mode: 'shadow', event, baseSha, headSha, comparisonBaseSha,
    changes, paths, scope, fallbackReasons: [...reasons].sort(),
    students: [...students].sort().map(id => ({ id, kind: roster.get(id) })),
    lessons: [...lessons.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, lesson]) => lesson),
    modules: [...modules].sort(),
    requiredChecks: checks.filter(name => !skipReasons[name]),
    skipReasons,
    comparison: { legacyDashboard, dashboardRecommendationDiffers: legacyMismatch }
  };
}

export function gitImpact({ root = process.cwd(), event, baseSha, headSha }) {
  const input = {
    event,
    baseSha: shaPattern.test(baseSha ?? '') ? baseSha : null,
    headSha: shaPattern.test(headSha ?? '') ? headSha : null
  };
  if (!['pull_request', 'push'].includes(event) || !input.baseSha || !input.headSha) {
    return classifyImpact({ ...input, fallback: 'unsupported-event-or-invalid-sha' });
  }
  let comparisonBaseSha = null;
  let changes = [];
  let legacyDashboard = null;
  try {
    for (const sha of [baseSha, headSha]) {
      if (git(root, ['cat-file', '-t', sha]).trim() !== 'commit') throw new Error('Expected commit');
    }
    const bases = event === 'pull_request'
      ? git(root, ['merge-base', '--all', baseSha, headSha]).trim().split('\n')
      : [baseSha];
    if (bases.length !== 1 || !shaPattern.test(bases[0])) {
      return classifyImpact({ ...input, fallback: 'ambiguous-merge-base' });
    }
    comparisonBaseSha = bases[0];
    changes = parseNameStatus(git(root, ['diff', '--name-status', '-z', '-M', '-l200', comparisonBaseSha, headSha, '--']));
    const legacy = classifyStudentDashboardChanges(git(root, ['diff', '--name-only', baseSha, headSha, '--']).split(/\r?\n/));
    legacyDashboard = { heavy: legacy.heavy, migrationRecovery: legacy.migrationRecovery };
    return classifyImpact({
      ...input, comparisonBaseSha, changes, legacyDashboard,
      roster: sourceRoster(root, [comparisonBaseSha, headSha])
    });
  } catch {
    return classifyImpact({ ...input, comparisonBaseSha, changes, legacyDashboard, fallback: 'git-comparison-unavailable' });
  }
}

function main() {
  const manifest = gitImpact({
    event: process.env.GITHUB_EVENT_NAME,
    baseSha: process.env.IMPACT_BASE_SHA,
    headSha: process.env.IMPACT_HEAD_SHA
  });
  const json = JSON.stringify(manifest, null, 2) + '\n';
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { scope, paths, students, lessons, comparison, fallbackReasons } = manifest;
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
      '## Publication impact (shadow)',
      '',
      `- Scope: **${scope}**`,
      `- Changed paths: ${paths.length}. Cabinets: ${students.length}. Lesson dates: ${lessons.length}.`,
      `- Dashboard recommendation differs from legacy: ${comparison.dashboardRecommendationDiffers ?? 'unknown'}.`,
      `- Full regression reasons: ${fallbackReasons.join(', ') || 'none'}.`,
      '',
      'Existing CI uses its current rules. See the JSON manifest in the job log.',
      ''
    ].join('\n'));
  }
  process.stdout.write(json);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

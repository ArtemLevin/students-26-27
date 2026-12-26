import fs from 'node:fs';
import path from 'node:path';

function scopeFromChanges(changed, forceFull = false) {
  const scope = [...(changed ?? [])];
  const full = forceFull || !changed || scope.some(file => file.startsWith('pipeline/student/publish/') ||
    file === '.github/workflows/mathml-layout-regression.yml' ||
    (/^(shared|design-system)\//.test(file) && /\.(css|js|mjs)$/i.test(file)));
  const impactedStudents = new Set(scope.filter(file => /^students\/[^/]+\//.test(file) &&
    /\.(css|js|mjs)$/i.test(file) && !file.includes('/tests/') && !file.endsWith('/lesson-registry.js'))
    .map(file => file.split('/')[1]));
  const changedHtml = scope.filter(file => /^students\/[^/]+\//.test(file) && /\.html$/i.test(file));
  return { scope, full, impactedStudents, changedHtml };
}

function validateShardCount(shardCount) {
  if (!Number.isSafeInteger(shardCount) || shardCount < 1) {
    throw new Error('Expected a positive MathML browser shard count');
  }
}

function isDocumentationOrMaterial(file) {
  return /^docs\/[^\n]+\.md$/i.test(file) ||
    /^students\/[a-z0-9_]+\/(?:pdf_docs|tex_docs|review_docs|images)\/[^\n]+\.(?:md|pdf|tex|png|jpe?g|webp)$/i.test(file);
}

export function mathmlBrowserDiffPlan({ changed, forceFull = false, shardCount }) {
  validateShardCount(shardCount);
  const { scope, full, impactedStudents, changedHtml } = scopeFromChanges(changed, forceFull);
  // Keep the full matrix for an unavailable diff, any possible page impact or
  // an unfamiliar path. HTML removals and both sides of renames are conservative.
  const controlOnly = !full && !impactedStudents.size && !changedHtml.length &&
    scope.every(isDocumentationOrMaterial);
  return {
    mode: controlOnly ? 'control-only' : 'full-matrix',
    proposedShards: controlOnly ? [0] : Array.from({ length: shardCount }, (_, index) => index)
  };
}

export function mathmlBrowserPlan({ root, changed, mathPages, forceFull = false, shardCount }) {
  validateShardCount(shardCount);
  const { full, impactedStudents, changedHtml } = scopeFromChanges(changed, forceFull);
  const files = [...new Set([
    ...mathPages.filter(file => full || changed?.has(file) || impactedStudents.has(file.split('/')[1])),
    ...changedHtml.filter(file => fs.existsSync(path.join(root, file)))
  ])].sort();
  const shards = Array.from({ length: shardCount }, () => []);
  for (const [index, file] of files.entries()) shards[index % shardCount].push(file);
  const proposedShards = shards.flatMap((files, index) => files.length ? [index] : []);
  // A control-only run still checks Chromium and both MathML rendering fixtures.
  if (!proposedShards.length) proposedShards.push(0);
  return { full, shards, proposedShards };
}

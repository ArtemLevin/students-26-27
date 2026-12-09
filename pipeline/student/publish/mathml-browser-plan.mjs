import fs from 'node:fs';
import path from 'node:path';

export function mathmlBrowserPlan({ root, changed, mathPages, forceFull = false, shardCount }) {
  if (!Number.isSafeInteger(shardCount) || shardCount < 1) {
    throw new Error('Expected a positive MathML browser shard count');
  }
  const scope = [...(changed ?? [])];
  const full = forceFull || !changed || scope.some(file => file.startsWith('pipeline/student/publish/') ||
    file === '.github/workflows/mathml-layout-regression.yml' ||
    (/^(shared|design-system)\//.test(file) && /\.(css|js|mjs)$/i.test(file)));
  const impactedStudents = new Set(scope.filter(file => /^students\/[^/]+\//.test(file) &&
    /\.(css|js|mjs)$/i.test(file) && !file.includes('/tests/') && !file.endsWith('/lesson-registry.js'))
    .map(file => file.split('/')[1]));
  const changedHtml = scope.filter(file => /^students\/[^/]+\//.test(file) &&
    /\.html$/i.test(file) && fs.existsSync(path.join(root, file)));
  const files = [...new Set([
    ...mathPages.filter(file => full || changed?.has(file) || impactedStudents.has(file.split('/')[1])),
    ...changedHtml
  ])].sort();
  const shards = Array.from({ length: shardCount }, () => []);
  for (const [index, file] of files.entries()) shards[index % shardCount].push(file);
  const proposedShards = shards.flatMap((files, index) => files.length ? [index] : []);
  // A control-only run still checks Chromium and both MathML rendering fixtures.
  if (!proposedShards.length) proposedShards.push(0);
  return { full, shards, proposedShards };
}

// Read-only inventory of routes exposed by the teacher navigator.
// HTML markers describe source text only. They cannot prove what a browser renders.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
function read(file) {
  const url = new URL(file, root);
  if (!fileURLToPath(url).startsWith(fileURLToPath(root))) throw Error('Outside repository');
  try { return readFileSync(url, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

const teacher = read('teacher/index.html');
const routes = [...teacher.matchAll(/href=["']\.\.\/(students\/[a-z0-9_]+(?:\/[a-z0-9_]+)*)\/site\/index\.html["']/g)].map(m => m[1]);
if (!routes.length || new Set(routes).size !== routes.length) throw Error('Empty or duplicate teacher routes');

function inspect(route) {
  const html = read(route + '/site/index.html');
  if (!html) throw Error('Missing index for ' + route);
  const contract = JSON.parse(read(route + '/student-contract.json') ?? 'null');
  const result = {
    route: route.slice('students/'.length),
    version: contract?.version ?? null,
    heatmapV2: /data-heatmap-version=["']2["']/.test(html),
    directRegistry: html.includes('lesson-registry.js'),
    coverageUI: html.includes('learning-coverage-ui.js')
  };
  if (contract?.version !== 2) return result;
  const local = file => {
    if (!/^site\/[a-zA-Z0-9_./-]+$/.test(file) || file.includes('..')) throw Error('Invalid contract path');
    return read(route + '/' + file);
  };
  // Match the generated JSON array accepted by scripts/ci/pdf-lesson.mjs without executing student JS.
  const source = local(contract.lessons.registry);
  const match = source?.match(/export const LESSONS\s*=\s*(\[[\s\S]*?\]);/);
  if (!match) throw Error('Unsupported registry for ' + route);
  const rows = JSON.parse(match[1]);
  const dates = rows.map(row => row.date);
  const latest = [...rows].sort((a,b) => b.date.localeCompare(a.date))[0];
  const card = html.match(/<article\b[^>]*class=["'][^"']*\blatest-card\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/i);
  const link = card?.[1].match(/href=["'](?:\.\/)?(\d\d\.\d\d\.\d\d\.html)["']/)?.[1];
  return { ...result, catalog: contract.competencies.catalog,
    catalogPresent: !!local(contract.competencies.catalog), count: rows.length,
    duplicateDates: dates.length - new Set(dates).size,
    latest: latest?.date, latestPagePresent: latest ? !!local('site/' + latest.href.replace(/^\.\//,'')) : null,
    firstIsLatest: dates[0] === latest?.date,
    staticCard: link, staticMismatch: link && latest ? link !== latest.href.replace(/^\.\//,'') : null };
}

const entries = routes.map(inspect);
const outside = readdirSync(new URL('students/', root), {withFileTypes:true})
  .filter(e => e.isDirectory() && !routes.includes('students/' + e.name)).map(e => e.name).sort();
console.log(JSON.stringify({entries, outside}, null, 2));

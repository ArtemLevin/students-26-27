import { projectPilotIndex } from '../../pipeline/student/publish/pilot-index.mjs';
// Admit one static PDF lesson only. Unknown files and executable changes retain browser QA.
import { parseLessonRegistrySource } from '../../pipeline/student/publication-contract.mjs';
import assert from 'node:assert/strict';
import { isCalendarDate } from '../../pipeline/student/contract.mjs';

function registry(source) {
  const match = /export const LESSONS\s*=\s*(\[[\s\S]*?\]);/.exec(source);
  assert.ok(match, 'Expected a generated lesson registry');
  return { rows: JSON.parse(match[1]), code: source.replace(match[0], '<lessons>') };
}

function plainPage(html) {
  return !/<(?:script|math|svg|canvas|object|embed|base|link|[\w-]+:math)\b|\son\w+\s*=|srcdoc|javascript:|@import|katex|mathjax/i.test(html);
}

export function isPdfViewer(html) {
  return plainPage(html) && /<iframe\b/i.test(html) && /\.pdf["']/i.test(html);
}

// Raw worksheet uploads have no browser surface. Never classify deletions here.
export function onlyDocuments(files) {
  return files.length > 0 && files.every(f =>
    /^students\/[a-z0-9_]+\/(?:pdf_docs\/[^/]+\.pdf|tex_docs\/[^/]+\.tex)$/i.test(f));
}

export function pdfScope(files, read, existed) {
  const pages = files.filter(f => f.endsWith('.html') && !f.endsWith('/site/index.html'));
  // Replaying the publisher can update only the metadata of an existing page.
  if (!pages.length) {
    const matches = files.map(f => /^students\/([a-z0-9_]+)\/site\/data\/lessons\/(20\d\d)-(\d\d)-(\d\d)\.lesson\.json$/.exec(f)).filter(Boolean);
    if (matches.length !== 1) return null;
    const [,id,y,m,d] = matches[0];
    const page = 'students/'+id+'/site/'+d+'.'+m+'.'+y.slice(-2)+'.html';
    if (!existed(page)) return null;
    pages.push(page);
  }
  if (pages.length !== 1) return null;
  const match = /^students\/([a-z0-9]+(?:_[a-z0-9]+)*)\/site\/(\d\d)\.(\d\d)\.(\d\d)\.html$/.exec(pages[0]);
  if (!match) return null;
  const [page, student, day, month, year] = match;
  const date = '20'+year+'-'+month+'-'+day;
  const base = day+'.'+month+'.'+year;
  const dir = 'students/'+student+'/';
  const site = dir+'site/';
  const allowed = new Set([page, dir+'pdf_docs/'+base+'.pdf', dir+'tex_docs/'+base+'.tex',
    site+'data/ktp-state.json', site+'data/mastery-state.json', site+'data/lessons/'+date+'.lesson.json',
    site+'data/practice-publications/'+date+'.json', 'pipeline/publication-intents/'+student+'/'+date+'.json']);
  if (!isCalendarDate(date)) return null;
  for (const f of files) {
    if (allowed.has(f)) continue;
    if (f === site+'dashboard.js' || f === site+'index.html') {
      // The publisher bumps only these two cache keys.
      const normalize = s => s.replace(/\b(dashboard|lesson-registry)\.js\?v=\d{8}\b/g, '$1.js?v=DATE');
      const before = read(f,'base'), after = read(f);
      if (student === 'filipp_luzianin' && f === site+'index.html' && files.includes(site+'lesson-registry.js')) {
        // Admit only the exact escaped card and fingerprint produced by the publisher.
        try {
          if (projectPilotIndex(before,read(site+'lesson-registry.js')) !== after) return null;
        } catch { return null; }
      } else if (normalize(before) !== normalize(after)) return null;
    } else if (f === site+'lesson-registry.js') {
      const before = registry(read(f,'base')), after = registry(read(f));
      const others = r => JSON.stringify(r.rows.filter(row => row.date !== date));
      if (before.code !== after.code || others(before) !== others(after)) return null;
    } else return null;
  }
  const html = read(page);
  if (!isPdfViewer(html)) return null;
  if (existed(page) && !plainPage(read(page,'base'))) return null;
  return {student,date,reason:'static-pdf-lesson',pdf:true};
}

// Check the published files using the same registry parser as the publisher.
export function checkPdfLesson({student,date,read}) {
  const [year,month,day] = date.split('-');
  const base = day+'.'+month+'.'+year.slice(-2);
  const dir = 'students/'+student+'/';
  const page = base+'.html', pdf = '../pdf_docs/'+base+'.pdf';
  const html = read(dir+'site/'+page).toString().replace(/<!--[\s\S]*?-->/g,'');
  assert.ok(isPdfViewer(html), 'Expected a static PDF viewer');
  const attr = (tag,name) => tag.match(new RegExp('\\s'+name+'\\s*=\\s*["\']([^"\']+)["\']','i'))?.[1];
  const frames = html.match(/<iframe\b[^>]*>/gi) ?? [];
  assert.equal(frames.length,1,'Expected one PDF viewer');
  assert.equal(attr(frames[0],'src'),pdf);
  assert.ok(attr(frames[0],'title')?.trim(), 'Missing viewer title');
  assert.ok(html.match(/<a\b[^>]*>/gi)?.some(a => attr(a,'href') === pdf),'Missing direct PDF link');
  assert.equal(attr(html.match(/<time\b[^>]*>/i)?.[0] ?? '','datetime'),date);
  assert.match(html, /<h1\b[^>]*>\s*[^<\s]/i);
  const bytes = read(dir+'pdf_docs/'+base+'.pdf');
  assert.ok(bytes.subarray(0,5).toString() === '%PDF-' && bytes.subarray(-1024).includes('%%EOF'), 'Invalid PDF envelope');
  const rows = parseLessonRegistrySource(read(dir+'site/lesson-registry.js').toString());
  const found = rows.filter(r => r.date === date || r.href === page);
  assert.equal(found.length,1,'Missing or duplicate archive entry');
  assert.equal(found[0].date,date);
  assert.equal(found[0].href,page);
  assert.ok(found[0].title?.trim(),'Missing tile title');
}

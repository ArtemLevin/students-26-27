import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  isCalendarDate, loadJson, resolveStudentContractPath, validateStudentContractData,
  validateStudentPackage
} from '../../pipeline/student/contract.mjs';
import { assertEvidenceAnchors, validateLessonPublicationIntentData } from '../../pipeline/student/publication-contract.mjs';

const originPlaceholder = 'http://lesson.invalid';
const studentPattern = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;
const mime = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript'], ['.mjs', 'text/javascript'],
  ['.css', 'text/css'], ['.json', 'application/json'], ['.pdf', 'application/pdf'],
  ['.svg', 'image/svg+xml'], ['.png', 'image/png'], ['.jpg', 'image/jpeg'],
  ['.webp', 'image/webp'], ['.woff2', 'font/woff2']
]);

function materialUrl(student, reference) {
  const base = `${originPlaceholder}/students/${student}/site/`;
  const url = new URL(reference, base);
  assert.equal(url.origin, originPlaceholder, 'Material must use the local site');
  const decoded = path.posix.normalize(decodeURIComponent(url.pathname));
  assert.ok(decoded.startsWith(`/students/${student}/`), 'Material must stay inside the student directory');
  return `${url.pathname}${url.search}${url.hash}`;
}

async function firstExisting(files) {
  for (const file of files) {
    try {
      await fs.access(file);
      return file;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return null;
}

function appliedOutcomeKey(outcome) {
  return JSON.stringify([outcome.competencyId, outcome.evidenceAnchor, outcome.relation]);
}

export async function loadLessonSpec({ root, student, date, intent, scenarios, requireIntent = false }) {
  assert.match(student ?? '', studentPattern, 'Invalid student ID');
  assert.ok(isCalendarDate(date), 'Use a valid YYYY-MM-DD lesson date');
  const folder = path.join(root, 'students', student);
  validateStudentPackage({ root, studentId: student });
  const contract = validateStudentContractData(loadJson(path.join(folder, 'student-contract.json')), { studentId: student });
  const metadataDir = resolveStudentContractPath(root, student, contract.lessons.metadataDir);
  const metadata = loadJson(path.join(metadataDir, `${date}.lesson.json`));
  assert.equal(metadata.date, date, 'Lesson metadata date disagrees with its filename');
  assert.ok(metadata.materials.html, 'Canonical metadata needs an HTML page');
  const materials = Object.fromEntries(Object.entries(metadata.materials).map(([name, reference]) =>
    [name, materialUrl(student, reference)]));
  const htmlFile = path.join(root, decodeURIComponent(new URL(materials.html, originPlaceholder).pathname));
  assertEvidenceAnchors(await fs.readFile(htmlFile, 'utf8'), metadata.outcomes, { label: 'Lesson HTML' });
  const intentFile = intent ? path.resolve(root, intent) : await firstExisting([
    path.join(metadataDir, `${date}.publication-intent.json`),
    path.join(folder, 'site/data/publication-intents', `${date}.json`),
    path.join(root, 'pipeline/publication-intents', student, `${date}.json`),
    path.join(root, 'pipeline/intents', `${student}-${date}.json`)
  ]);
  if (intentFile) {
    const reviewed = validateLessonPublicationIntentData(loadJson(intentFile), { studentId: student });
    assert.equal(reviewed.lessonDate, date, 'Reviewed intent date does not match');
    assert.deepEqual(metadata.outcomes.map(appliedOutcomeKey).sort(),
      reviewed.outcomes.filter(item => item.decision === 'apply').map(appliedOutcomeKey).sort(),
      'Published evidence disagrees with the reviewed intent');
    assert.deepEqual([...metadata.ktpRefs].sort(),
      reviewed.ktpMatches.filter(item => item.decision === 'apply').map(item => item.ktpId).sort(),
      'Published KTP links disagree with the reviewed intent');
  } else {
    assert.ok(!requireIntent, 'Reviewed publication intent is required');
  }
  const scenarioFile = scenarios ? path.resolve(root, scenarios) : await firstExisting([
    path.join(root, 'scripts/ci/lesson-browser-scenarios', student, `${date}.json`)
  ]);
  const browserSpec = scenarioFile ? loadJson(scenarioFile) : {};
  const pages = Object.fromEntries(Object.entries(materials).filter(([, reference]) =>
    new URL(reference, originPlaceholder).pathname.endsWith('.html')));
  for (const name of Object.keys(pages)) {
    if (name !== 'html') {
      assert.ok(browserSpec[name]?.cases?.length, `Provide explicit browser scenarios for ${name}`);
    }
  }
  for (const name of Object.keys(browserSpec)) assert.ok(pages[name], `Unknown HTML material: ${name}`);
  return { student, date, materials, pages, browserSpec, reviewedIntent: Boolean(intentFile) };
}

async function serveDirectory(root, request, response) {
  let target;
  try {
    const url = new URL(request.url, originPlaceholder);
    const relative = decodeURIComponent(url.pathname);
    if (!/^\/(?:students|shared|design-system|useful_edu_materials|teacher)\//.test(relative) ||
        relative.split('/').some(part => part.startsWith('.'))) throw new Error('Out of scope');
    target = await fs.realpath(path.join(root, relative));
    if (!target.startsWith(root + path.sep)) throw new Error('Out of scope');
    if (!(await fs.stat(target)).isFile()) throw new Error('Not a file');
    const data = request.method === 'HEAD' ? undefined : await fs.readFile(target);
    response.writeHead(200, {
      'Content-Type': mime.get(path.extname(target)) ?? 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    response.end(data);
  } catch {
    response.writeHead(404).end();
  }
}

export async function inspectPage(page, url, themeToggle) {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.goto(url, { waitUntil: 'load' });
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme });
      if (themeToggle) {
        const html = page.locator('html');
        if ((await html.getAttribute('data-theme') ?? 'light') !== theme) await page.locator(themeToggle).click();
        assert.equal(await html.getAttribute('data-theme') ?? 'light', theme);
      }
      const quality = await page.evaluate(() => {
        const ids = [...document.querySelectorAll('[id]')].map(element => element.id);
        const structure = 'math,mrow,mi,mn,mo,mfrac,msqrt,msup,msub,msubsup,mover,munder';
        const mathErrors = [...document.querySelectorAll(structure)].filter(element => {
          if (!element.getClientRects().length) return false;
          const style = getComputedStyle(element);
          return element.namespaceURI !== 'http://www.w3.org/1998/Math/MathML' || !style.display.split(' ').includes('math');
        }).length;
        return { width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth,
          duplicateIds: ids.length - new Set(ids).size, mathErrors };
      });
      assert.equal(quality.duplicateIds, 0, `Duplicate IDs at ${url}`);
      assert.equal(quality.mathErrors, 0, `Non-native visible MathML at ${url}`);
      assert.ok(quality.scroll <= quality.width + 2, `Horizontal overflow at ${url} (${width}, ${theme})`);
    }
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => {
      const active = document.activeElement;
      return active && active !== document.body && active.getClientRects().length > 0;
    }), `No visible keyboard focus at ${url}`);
  }
}

async function checkLocalLinks(page, origin, seen, lessonStem, knownPages) {
  const links = await page.locator('a[href]').evaluateAll(anchors => [...new Set(anchors.map(anchor => anchor.href))]);
  const current = new URL(page.url());
  for (const link of links) {
    const target = new URL(link);
    if (target.origin !== origin) continue;
    if (target.pathname.startsWith(lessonStem + '-') && target.pathname.endsWith('.html')) {
      assert.ok(knownPages.has(target.pathname), `Companion page needs metadata and a scenario: ${target.pathname}`);
    }
    if (target.pathname === current.pathname && target.hash) {
      const id = decodeURIComponent(target.hash.slice(1));
      assert.ok(await page.evaluate(id => Boolean(document.getElementById(id)), id), `Missing anchor: ${target.hash}`);
    }
    target.hash = '';
    if (!seen.has(target.href)) {
      const response = await page.request.head(target.href);
      assert.equal(response.status(), 200, `Broken internal link: ${target.pathname}`);
      seen.add(target.href);
    }
  }
}

async function checkScenarios(page, url, cases = []) {
  for (const scenario of cases) {
    assert.ok(scenario.name && scenario.steps?.length, 'Scenario needs a name and explicit steps');
    assert.ok(scenario.steps.some(step => step.action === 'expectText' || step.action === 'expectAttribute'),
      `Scenario lacks an assertion: ${scenario.name}`);
    assert.ok(!scenario.hash || /^#[\w-]+$/.test(scenario.hash), 'Invalid scenario hash');
    await page.goto(url + (scenario.hash ?? ''), { waitUntil: 'load' });
    for (const { action, selector, value, attribute } of scenario.steps) {
      assert.ok(typeof selector === 'string' && selector.length, `Missing selector in ${scenario.name}`);
      const control = page.locator(selector);
      if (action === 'click') await control.click();
      else if (action === 'check') await control.check();
      else if (action === 'press') await control.press(value);
      else if (action === 'expectText') assert.equal((await control.textContent()).trim(), value, scenario.name);
      else if (action === 'expectTextDifferent') assert.notEqual((await control.textContent()).trim(), value, scenario.name);
      else if (action === 'expectAttribute') assert.equal(await control.getAttribute(attribute), value, scenario.name);
      else throw new Error(`Unknown browser scenario action: ${action}`);
    }
  }
}

export async function checkCabinetLink(page, lessonUrl) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const cabinetUrl = new URL('index.html', lessonUrl);
  const expected = new URL(lessonUrl).pathname;
  const hasLessonLink = () => page.locator('a[href]').evaluateAll(
    (links, pathname) => links.some(link => new URL(link.href).pathname === pathname &&
      new URL(link.href).origin === location.origin), expected
  );
  async function checkCurrentPage() {
    if (await hasLessonLink()) return true;
    const archive = page.locator('#archiveToggle');
    if (await archive.isVisible() && await archive.getAttribute('aria-expanded') === 'false') await archive.click();
    const next = page.locator('#archiveNext');
    while (await next.isVisible() && await next.isEnabled()) {
      if (await hasLessonLink()) return true;
      const before = await page.locator('#archivePageInfo').textContent();
      await next.click();
      assert.notEqual(await page.locator('#archivePageInfo').textContent(), before, 'Archive pagination did not advance');
    }
    return hasLessonLink();
  }
  await page.goto(cabinetUrl.href, { waitUntil: 'load' });
  if (await checkCurrentPage()) return;
  // Editorial cabinets expose the actual archive as a separate page.
  // Follow only links present in this cabinet, on its own origin and directory.
  const allowed = ['archive.html', 'lessons.html'].map(name => new URL(name, cabinetUrl).pathname);
  const links = await page.locator('a[href]').evaluateAll((anchors, paths) =>
    [...new Set(anchors.map(a => new URL(a.href)).filter(url =>
      url.origin === location.origin && paths.includes(url.pathname)).map(url => url.href))], allowed);
  for (const href of links) {
    await page.goto(href, { waitUntil: 'load' });
    if (await checkCurrentPage()) return;
    try {
      await page.waitForFunction(pathname => [...document.querySelectorAll('a[href]')].some(a =>
        new URL(a.href).origin === location.origin && new URL(a.href).pathname === pathname), expected,
        { timeout: 2500 });
      return;
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
    }
  }
  assert.fail('Cabinet does not link to the published lesson');
}

export async function runLessonBrowserQa({ root = process.cwd(), chromium, executablePath, checkCabinet = false, ...options }) {
  const spec = await loadLessonSpec({ root, ...options });
  const canonicalRoot = await fs.realpath(root);
  const server = http.createServer((request, response) => void serveDirectory(canonicalRoot, request, response));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ executablePath });
    const context = await browser.newContext({ serviceWorkers: 'block' });
    context.setDefaultTimeout(7500);
    const failures = [];
    await context.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(origin + '/') || url.startsWith('data:')) return route.continue();
      failures.push('External resource requested: ' + new URL(url).origin);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => failures.push(error.message));
    page.on('requestfailed', request => {
      const url = new URL(request.url());
      const error = request.failure()?.errorText;
      if (url.origin === origin && error !== 'net::ERR_ABORTED') failures.push(`Request failed: ${url.pathname} (${error})`);
    });
    page.on('response', response => {
      if (response.status() >= 400) failures.push(`HTTP ${response.status()} ${new URL(response.url()).pathname}`);
    });
    for (const reference of Object.values(spec.materials)) {
      const response = await context.request.head(origin + reference);
      assert.equal(response.status(), 200, `Unavailable material: ${reference}`);
    }
    const seenLinks = new Set();
    const lessonStem = new URL(spec.pages.html, origin).pathname.replace(/\.html$/, '');
    const knownPages = new Set(Object.values(spec.pages).map(reference => new URL(reference, origin).pathname));
    for (const [name, reference] of Object.entries(spec.pages)) {
      const browserSpec = spec.browserSpec[name];
      const url = origin + reference;
      await inspectPage(page, url, browserSpec?.themeToggle);
      await checkLocalLinks(page, origin, seenLinks, lessonStem, knownPages);
      await checkScenarios(page, url, browserSpec?.cases);
    }
    if (checkCabinet) await checkCabinetLink(page, origin + spec.pages.html);
    assert.deepEqual(failures, [], 'Browser observed network or JavaScript failures');
    return { student: spec.student, date: spec.date, reviewedIntent: spec.reviewedIntent,
      ...(checkCabinet ? { cabinetLink: true } : {}),
      pages: Object.keys(spec.pages), scenarios: Object.values(spec.browserSpec).reduce((sum, spec) => sum + (spec.cases?.length ?? 0), 0) };
  } finally {
    try {
      await browser?.close();
    } finally {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    student: { type: 'string' }, date: { type: 'string' }, intent: { type: 'string' },
    scenarios: { type: 'string' }, 'require-intent': { type: 'boolean' }, 'check-cabinet': { type: 'boolean' }
  } });
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const result = await runLessonBrowserQa({ ...values, requireIntent: values['require-intent'], checkCabinet: values['check-cabinet'],
    executablePath: process.env.CHROMIUM_EXECUTABLE, chromium });
  console.log(JSON.stringify(result));
}

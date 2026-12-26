import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectPage, checkCabinetLink } from '../lesson-browser-qa.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

test('accepts native MathML and detects invalid markup and a collapsed formula', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const content = `<!doctype html><meta name="viewport" content="width=device-width">
    <main id="main"><button>Начать</button><math><mi>x</mi><mo>+</mo><mn>1</mn></math></main>`;
  await page.route('http://lesson.example/**', route => {
    const url = new URL(route.request().url());
    const html = url.pathname === '/duplicate' ? content + '<div id="main"></div>'
      : url.pathname === '/collapsed' ? '<style>math{display:block}</style>' + content : content;
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
  });
  await inspectPage(page, 'http://lesson.example/ok');
  await assert.rejects(inspectPage(page, 'http://lesson.example/duplicate'), /Duplicate IDs/);
  await assert.rejects(inspectPage(page, 'http://lesson.example/collapsed'), /Non-native visible MathML/);
});

test('follows a linked separate archive and still rejects an absent lesson', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const origin = 'http://lesson.example';
  await page.route(origin + '/**', route => {
    const url = new URL(route.request().url());
    const html = url.pathname.endsWith('/index.html') ? '<a href="archive.html">Архив</a>' :
      '<a href="26.10.26.html">Занятие</a>';
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
  });
  const directory = origin + '/students/fixture/site/';
  await checkCabinetLink(page, directory + '26.10.26.html');
  await assert.rejects(checkCabinetLink(page, directory + '01.11.26.html'), /Cabinet does not link/);
});

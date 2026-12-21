import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const teacherDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.dirname(teacherDir);
const page = await readFile(path.join(teacherDir, "index.html"), "utf8");
const urls = [...page.matchAll(/\bhref="(\.\.\/students\/[^"]+\/index\.html)"/g)].map(match => match[1]);
const slugs = [...page.matchAll(/\bdata-slug="([^"]+)"/g)].map(match => match[1]);

test("has one tile per student and links to every subject navigator", async () => {
  const studentDirs = await readdir(path.join(repoRoot, "students"), { withFileTypes: true });
  const available = [];
  for (const entry of studentDirs) {
    if (!entry.isDirectory()) continue;
    try {
      await access(path.join(repoRoot, "students", entry.name, "site", "index.html"));
      available.push(entry.name);
    } catch { /* A student directory without a homepage is not a navigator. */ }
  }

  assert.equal(slugs.length, new Set(slugs).size, "student tiles must be unique");
  assert.equal(slugs.length, 23, "expected 23 distinct student tiles");
  assert.equal(urls.length, new Set(urls).size, "links must be unique");
  assert.equal(urls.length, 26, "include three additional subject navigators");

  const {directory}=await import('../services/teacher/roster.mjs');
  const rendered=directory(repoRoot,page);
  const standardPages = new Set(available.map(slug => "../students/" + slug + "/site/index.html"));
  for (const standardPage of standardPages) {
    assert.ok(rendered.includes(standardPage), "missing navigator: " + standardPage);
  }
  assert.ok(urls.includes("../students/xenia_klykova/chemistry/site/index.html"));
  assert.ok(urls.includes("../students/volodia_khachaturian_math/site/index.html"), "Volodia mathematics cabinet must be reachable");
  assert.ok(urls.includes("../students/sofya_luzianina/site/index.html"), "Sofia physics cabinet must be reachable");
  assert.match(page, /data-slug="sofya_luzianina"[^>]*data-level="ЕГЭ"[^>]*data-topics="physics"/, "Sofia tile must support exam and physics filters");
  assert.ok(urls.includes("../students/agnia/site/index.html"), "Agnia cabinet must be reachable");
  assert.ok(urls.includes("../students/filipp_luzianin/site/index.html"), "Filipp cabinet must be reachable");
  assert.match(page, /data-slug="filipp_luzianin"[^>]*data-level="9 класс"[^>]*data-topics="physics"/, "Filipp tile must support grade and physics filters");
  assert.match(page, /<option>9 класс<\/option>/, "Grade 9 must be selectable");
  assert.ok(urls.includes("../students/denis_ermolaev/site/index.html"), "Denis cabinet must be reachable");
  assert.ok(urls.includes("../students/daniil_khriastov/site/index.html"), "Daniil cabinet must be reachable");
  assert.match(page, /data-slug="daniil_khriastov"[^>]*data-level="ЕГЭ"[^>]*data-topics="math"/, "Daniil tile must support exam and subject filters");
  assert.match(page, /data-slug="denis_ermolaev"[^>]*data-level="ЕГЭ"[^>]*data-topics="math"/, "Denis tile must support exam and subject filters");
  for (const url of urls) {
    const resolved = path.resolve(teacherDir, url);
    assert.ok(resolved.startsWith(path.join(repoRoot, "students") + path.sep), "link escapes student tree");
    await access(resolved);
  }
});

test("teacher-only navigation does not embed private URL tokens", () => {
  assert.match(page, /<meta name="robots" content="noindex,nofollow,noarchive">/);
  assert.match(page, /<meta name="referrer" content="no-referrer">/);
  assert.ok(urls.every(url => url.startsWith("../students/")));
});

test("loads local assets without external dependencies", async () => {
  for (const file of ["style.css", "app.js"]) await access(path.join(teacherDir, file));
  assert.match(page, /<link rel="stylesheet" href="\.\/style\.css">/);
  assert.match(page, /<script src="\.\/app\.js" defer><\/script>/);
  assert.match(page, /<strong>23<\/strong><span>учеников<\/span>/);
  assert.match(page, /<strong>26<\/strong><span>предметных/);
});

import './lesson.browser.mjs';

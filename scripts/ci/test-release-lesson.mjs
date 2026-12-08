import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { previewRelease } from '../release-lesson.mjs';

const valid = { version: 1, studentId: 'example', date: '2026-12-03', intent: 'intent.json', files: [] };

async function tempManifest(t, manifest) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'release-manifest-test-'));
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const file = path.join(temp, 'manifest.json');
  await fs.writeFile(file, JSON.stringify(manifest));
  return file;
}

test('rejects invalid lesson dates and unsupported manifest fields before reaching Git', async t => {
  for (const manifest of [
    { ...valid, date: '2026-02-29' },
    { ...valid, studentId: '../another-student' },
    { ...valid, stage04: false },
    { ...valid, deploy: true }
  ]) {
    const manifestPath = await tempManifest(t, manifest);
    await assert.rejects(previewRelease({ manifestPath, repository: '/' }), /Invalid release manifest/);
  }
});

test('rejects outputs outside the student and date scope and duplicates', async t => {
  const entry = { source: 'lesson.html', destination: 'site/03.12.26.html' };
  for (const files of [
    [entry, entry],
    [{ ...entry, destination: '../other/site/03.12.26.html' }],
    [{ ...entry, destination: 'site/04.12.26.html' }],
    [{ ...entry, destination: 'site/data/lessons/2026-12-03.lesson.json' }],
    [{ ...entry, replaceFrom: 'not-a-digest' }]
  ]) {
    const manifestPath = await tempManifest(t, { ...valid, files });
    await assert.rejects(previewRelease({ manifestPath, repository: '/' }), /Invalid or duplicate release asset/);
  }
});

test('rejects candidate paths escaping the manifest directory', async t => {
  const manifestPath = await tempManifest(t, { ...valid, intent: '../intent.json' });
  await assert.rejects(previewRelease({ manifestPath, repository: '/' }), /Input files must be relative/);
});

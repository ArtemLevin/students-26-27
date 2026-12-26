import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,writeFile,mkdir,access,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {stopBrowserChild,removeBrowserProfile,waitForDevToolsPort} from './chromium-cleanup.mjs';

test('owned process is stopped before private profile deletion',async()=>{
  const profile=await mkdtemp(path.join(os.tmpdir(),'ci-browser-test-'));
  const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});
  try {
    await once(child,'spawn');
    await mkdir(path.join(profile,'Default'));
    await writeFile(path.join(profile,'Default','test'),'fixture');
    await stopBrowserChild(child,{graceMs:2000,killMs:2000});
    assert.ok(child.exitCode!==null||child.signalCode!==null);
    await removeBrowserProfile(profile);
    await assert.rejects(access(profile),{code:'ENOENT'});
    await removeBrowserProfile(profile);
  } finally {
    if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
    await rm(profile,{recursive:true,force:true});
  }
});

test('TERM-resistant child escalates to KILL', {skip:process.platform==='win32'}, async()=>{
  const child=spawn(process.execPath,['-e',"process.on('SIGTERM',()=>{});process.stdout.write('ready');setInterval(()=>{},1000)"],{stdio:['ignore','pipe','ignore']});
  try {
    await once(child.stdout,'data');
    await stopBrowserChild(child,{graceMs:50,killMs:2000});
    assert.equal(child.signalCode,'SIGKILL');
  } finally {
    if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
  }
});

test('DevTools waits for a complete and valid first line', async t => {
  const profile = await mkdtemp(path.join(os.tmpdir(), 'chrome-port-fixture-'));
  t.after(() => rm(profile, {recursive: true, force: true}));
  const activePortPath = path.join(profile, 'DevToolsActivePort');
  const child = {exitCode: null, signalCode: null};
  const once = {attempts: 1, intervalMs: 0};
  await assert.rejects(waitForDevToolsPort(child, profile, once), /DevTools port unavailable/);
  for (const partial of ['', '432', '65536\n']) {
    await writeFile(activePortPath, partial);
    await assert.rejects(waitForDevToolsPort(child, profile, once), /DevTools port unavailable/);
  }
  await writeFile(activePortPath, '43210\n/devtools/browser/example');
  assert.equal(await waitForDevToolsPort(child, profile, once), 43210);
  await assert.rejects(waitForDevToolsPort({exitCode: 1, signalCode: null}, profile, once), /Chrome terminated/);
});

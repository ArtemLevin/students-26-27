import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {validateManifest,classifySource,assertPublisherPlan,targetPath} from '../plan.mjs';
import {sha256,verifyBundle,assertKtpPreserved,assertRegistryPreserved,assertCacheProjection} from '../verify.mjs';

const prefix='students/example/';
const date='2026-12-02';
const intentPath=prefix+'publication-intents/'+date+'.json';
const html=prefix+'site/02.12.26.html';
const manifest={version:1,studentId:'example',lessonDate:date,sourceSha:'a'.repeat(40),archiveRef:'archive/backlog-20261208-pr-1',intentPath,reviewedWarnings:[],files:[{path:html,blobSha:'b'.repeat(40)},{path:intentPath,blobSha:'c'.repeat(40)}]};
test('accepts dated source files; rejects missing, duplicate and protected paths',()=>{
  assert.equal(validateManifest(manifest).base,'02.12.26');
  for(const p of [prefix+'site/lesson-registry.js',prefix+'site/mastery-authority.js',prefix+'../secret',prefix+'site/01.12.26.html']){
    assert.throws(()=>validateManifest({...manifest,files:[...manifest.files,{path:p,blobSha:'d'.repeat(40)}]}),/allowlist/);
  }
  assert.throws(()=>validateManifest({...manifest,files:[manifest.files[0]]}),/intent/);
  assert.throws(()=>validateManifest({...manifest,files:[...manifest.files,manifest.files[0]]}),/Duplicate/);
});
test('canonical intent is accepted only for the exact student/date and remains exclusive',()=>{
  const canonical='pipeline/publication-intents/example/'+date+'.json';
  const current={...manifest,intentPath:canonical,files:[manifest.files[0],{path:canonical,blobSha:'c'.repeat(40)}]};
  assert.doesNotThrow(()=>validateManifest(current));
  assert.throws(()=>validateManifest({...current,files:[...current.files,manifest.files[1]]}),/Multiple intents/);
  for(const p of ['pipeline/publication-intents/other/'+date+'.json','pipeline/publication-intents/example/2026-12-03.json'])assert.throws(()=>validateManifest({...current,intentPath:p,files:[current.files[0],{path:p,blobSha:'c'.repeat(40)}]}),/allowlist/);
});
test('source creation and exact replay; conflicting existing bytes blocked',()=>{
  assert.equal(classifySource(null,Buffer.from('x'),html),'create');
  assert.equal(classifySource(Buffer.from('x'),Buffer.from('x'),html),'unchanged');
  assert.throws(()=>classifySource(Buffer.from('y'),Buffer.from('x'),html),/conflict/);
});
test('rejects symlink traversal and parent paths',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'lesson-recovery-'));
  try{
    fs.symlinkSync(os.tmpdir(),path.join(root,'link'),'dir');
    assert.throws(()=>targetPath(root,'link/file'),/Symlink/);
    assert.throws(()=>targetPath(root,'../file'));
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('publisher guard blocks conflicts, review, unexpected warnings, protected writes and KTP/mastery claims',()=>{
  const plan={executable:true,reviewItems:[],conflicts:[],warnings:[],ktpChanges:{},masteryChanges:{},changedFiles:['registry']};
  const paths={allowed:new Set(['registry'])};
  assert.doesNotThrow(()=>assertPublisherPlan(plan,manifest,paths));
  for(const patch of [{executable:false},{reviewItems:[{}]},{conflicts:[{}]},{warnings:['new']},{ktpChanges:{x:1}},{masteryChanges:{x:1}},{changedFiles:['mastery']}]){
    assert.throws(()=>assertPublisherPlan({...plan,...patch},manifest,paths));
  }
});
test('output verification rejects incomplete, extra or corrupted bundles',()=>{
  const bytes=Buffer.from('exact bytes');
  const record={path:html,bytes:bytes.length,sha256:sha256(bytes),base64:bytes.toString('base64')};
  assert.doesNotThrow(()=>verifyBundle([record],[html]));
  assert.throws(()=>verifyBundle([],[html]),/Incomplete/);
  assert.throws(()=>verifyBundle([record,record],[html]),/extra/);
  assert.throws(()=>verifyBundle([{...record,sha256:'0'.repeat(64)}],[html]),/SHA-256/);
  assert.throws(()=>verifyBundle([{...record,bytes:0}],[html]),/byte count/);
});
test('KTP permits only the publisher date projection',()=>{
  const a=JSON.stringify({updated:'2026-11-20',records:{x:{status:'done'}}});
  assert.doesNotThrow(()=>assertKtpPreserved(a,JSON.stringify({updated:date,records:{x:{status:'done'}}}),date));
  assert.throws(()=>assertKtpPreserved(a,JSON.stringify({updated:date,records:{}}),date),/KTP records/);
});
test('cache consumer edits may only change the canonical cache version',()=>{
  const a=Buffer.from('import {LESSONS} from "./lesson-registry.js?v=20261120";');
  const b=Buffer.from('import {LESSONS} from "./lesson-registry.js?v=20261202";');
  assert.doesNotThrow(()=>assertCacheProjection(a,b,'site/dashboard.js',date));
  assert.throws(()=>assertCacheProjection(a,Buffer.from('other code'),'site/dashboard.js',date),/Unexpected/);
});
test('historical registry entries cannot disappear or change',()=>{
  const old={date:'2026-11-20',href:'20.11.26.html',title:'old',outcomes:[]};
  const next={date,href:'02.12.26.html',title:'new',outcomes:[]};
  const src=records=>'export const LESSONS='+JSON.stringify(records)+';\n';
  assert.equal(assertRegistryPreserved(src([old]),src([next,old]),date),date);
  assert.throws(()=>assertRegistryPreserved(src([old]),src([next]),date));
  assert.throws(()=>assertRegistryPreserved(src([old]),src([next,{...old,title:'changed'}]),date));
});

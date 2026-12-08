import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {parseLessonRegistrySource} from '../publication-contract.mjs';
import {git,targetPath} from './plan.mjs';

export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export const readOptional=(root,p)=>{const file=targetPath(root,p);return fs.existsSync(file)?fs.readFileSync(file):null;};

export function changedPaths(root){
  const rows=git(root,['status','--porcelain=v1','-z','--untracked-files=all']).split('\0').filter(Boolean);
  return rows.map(row=>{
    assert.ok(row.startsWith(' M ')||row.startsWith('?? '),'Unexpected git status: '+row);
    return row.slice(3);
  }).sort();
}

export function assertRegistryPreserved(before,after,lessonDate){
  // Registry parsing uses a VM realm; normalize JSON records before strict structural comparison.
  const normalize=source=>JSON.parse(JSON.stringify(parseLessonRegistrySource(source)));
  const old=normalize(before),next=normalize(after);
  assert.equal(next.filter(x=>x.date===lessonDate).length,1,'Missing or duplicate recovered lesson');
  assert.equal(next.length,old.length+(old.some(x=>x.date===lessonDate)?0:1),'Unexpected registry record count');
  for(const record of old)assert.deepEqual(next.find(x=>x.date===record.date),record,'Changed historical registry record: '+record.date);
  return next.map(x=>x.date).sort().at(-1);
}

export function assertKtpPreserved(before,after,lessonDate){
  const a=JSON.parse(before),b=JSON.parse(after);
  assert.equal(b.updated,[a.updated,lessonDate].filter(Boolean).sort().at(-1));
  assert.deepEqual({...b,updated:a.updated},a,'KTP records or other state changed');
}

export function assertCacheProjection(before,after,file,latest){
  if(before===null||after===null){assert.deepEqual(after,before,'Unexpected cache consumer creation/removal');return;}
  const version=latest.replaceAll('-','');
  const pattern=file.endsWith('/dashboard.js')?/(from\s+["']\.\/lesson-registry\.js)(?:\?v=[^"']*)?(["'])/g:/(<script\b[^>]*\bsrc=["'](?:\.\/)?dashboard\.js)(?:\?v=[^"']*)?(["'])/g;
  const expected=before.toString('utf8').replace(pattern,'$1?v='+version+'$2');
  assert.ok(after.equals(before)||after.equals(Buffer.from(expected)),'Unexpected cache consumer edit: '+file);
}

export function verifyBundle(bundle,expectedPaths){
  assert.ok(Array.isArray(bundle));
  assert.deepEqual(bundle.map(x=>x.path).sort(),[...expectedPaths].sort(),'Incomplete or extra output');
  for(const record of bundle){
    assert.equal(typeof record.base64,'string');
    const bytes=Buffer.from(record.base64,'base64');
    assert.equal(bytes.toString('base64'),record.base64,'Noncanonical base64');
    assert.equal(bytes.length,record.bytes,'Wrong byte count: '+record.path);
    assert.equal(sha256(bytes),record.sha256,'Wrong SHA-256: '+record.path);
  }
}

export function verifyRecovery(root,paths,before,sources,planned,lessonDate){
  const read=p=>readOptional(root,p);
  for(const p of paths.protectedPaths)assert.deepEqual(read(p),before.get(p),'Protected file changed: '+p);
  for(const entry of sources)assert.deepEqual(read(entry.path),entry.bytes,'Source changed: '+entry.path);
  const latest=assertRegistryPreserved(before.get(paths.registry).toString('utf8'),read(paths.registry).toString('utf8'),lessonDate);
  assertKtpPreserved(before.get(paths.ktp).toString('utf8'),read(paths.ktp).toString('utf8'),lessonDate);
  if(before.get(paths.metadata)!==null)assert.deepEqual(read(paths.metadata),before.get(paths.metadata),'Existing metadata changed');
  assert.ok(read(paths.metadata),'Metadata output missing');
  for(const p of paths.cache)assertCacheProjection(before.get(p),read(p),p,latest);
  const expected=[...new Set([...sources.filter(x=>x.kind==='create').map(x=>x.path),...planned])].sort();
  assert.deepEqual(changedPaths(root),expected,'Unexpected checkout changes');
  const outputs=expected.map(p=>{const bytes=read(p);assert.ok(bytes,'Output missing: '+p);return {path:p,bytes:bytes.length,sha256:sha256(bytes),base64:bytes.toString('base64')};});
  verifyBundle(outputs,expected);
  return outputs;
}

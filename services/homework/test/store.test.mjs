import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, symlinkSync, appendFileSync, existsSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore, restore } from '../persistence/store.mjs';
import { golden, id } from '../../../contracts/homework-analytics-v1/fixtures/golden.mjs';
import { summarize } from '../../../shared/homework/metrics.mjs';

function setup(t) {
  const root=mkdtempSync(join(tmpdir(),'haos-'));
  const dir=join(root,'active');
  // Windows locks an open SQLite file. Always close before removing its directory.
  let store;
  t.after(()=>{
    store?.close();
    rmSync(root,{recursive:true,force:true,maxRetries:3});
  });
  store=openStore(dir,{create:true});
  const {assignment,submissions,reviews,asOf}=golden();
  const command=(kind,payload,expectedVersion)=>({assignmentId:assignment.id,
    expectedVersion,actor:id(4),eventId:id(1000+expectedVersion),at:asOf,kind,payload});
  const create=command('create',assignment,0);
  const submit=command('submit',submissions[0],1);
  const approve=command('approve',{review:reviews[0],expectedRevision:0,confirmedBy:id(4)},2);
  return {root,dir,store,create,submit,approve,command};
}

test('replay, stale client, immutable history and separate SQLite connection',t=>{
  const {store,dir,create,submit,approve}=setup(t);
  store.append(create);
  const second=openStore(dir);
  try {
    assert.equal(second.read(id(2)).version,1);
    store.append(submit);
    assert.deepEqual(second.append(submit),{version:2,changed:false});
    assert.throws(()=>second.append({...submit,eventId:id(800)}),/stale/);
    assert.throws(()=>store.append({...submit,actor:id(803)}),/event conflict/);
    second.append(approve);
    assert.equal(store.read(id(2),1).snapshot.submissions.length,0);
    assert.equal(summarize(store.read(id(2)).snapshot).quality.value,1);
    assert.deepEqual({...store.status()},{assignments:1,events:3,pending:3});
    assert.throws(()=>openStore(dir,{create:true}),/EEXIST/);
  } finally { second.close(); }
});

test('outbox fault rolls back assignment, revision and audit together',t=>{
  const {store,dir,create}=setup(t);
  const fault=new DatabaseSync(join(dir,'homework.sqlite'));
  try {
    fault.exec("CREATE TRIGGER interrupt BEFORE INSERT ON outbox BEGIN SELECT RAISE(ABORT,'test fault'); END;");
    assert.throws(()=>store.append(create),/test fault/);
    assert.equal(store.read(id(2)),null);
    assert.deepEqual({...store.status()},{assignments:0,events:0,pending:0});
    fault.exec('DROP TRIGGER interrupt');
    assert.equal(store.append(create).version,1);
  } finally { fault.close(); }
});

test('golden cohort survives backup, fresh restore and replay',async t=>{
  const {store,root,dir,create,command}=setup(t);
  store.append(create);
  let v=1;
  for (const s of golden().submissions) store.append(command('submit',s,v++));
  for (const review of golden().reviews)
    store.append(command('approve',{review,expectedRevision:0,confirmedBy:id(4)},v++));
  const folder=join(root,'backup'), target=join(root,'restored');
  const hash=await store.backupTo(folder);
  await assert.rejects(()=>store.backupTo(folder),/EEXIST/);
  assert.throws(()=>restore(folder,dir,hash),/EEXIST/);
  restore(folder,target,hash);
  const other=openStore(target);
  try {
    assert.deepEqual(summarize(other.read(id(2)).snapshot),summarize(golden()));
    assert.deepEqual(other.status(),store.status());
    assert.equal(other.append(create).changed,false);
    assert.equal(other.read(id(2)).version,16);
  } finally { other.close(); }
  appendFileSync(join(folder,'backup.sqlite'),'damage');
  assert.throws(()=>restore(folder,join(root,'bad'),hash),/checksum/);
  assert.equal(existsSync(join(root,'bad','homework.sqlite')),false);
});

test('rejected student and reviewer leave the database unchanged',t=>{
  const {store,create,submit,approve}=setup(t);
  store.append(create);
  assert.throws(()=>store.append({...submit,payload:{...submit.payload,studentKey:id(999)}}));
  assert.equal(store.append(submit).version,2);
  assert.throws(()=>store.append({...approve,actor:id(999)}),/reviewer mismatch/);
  assert.equal(store.read(id(2)).version,2);
});

test('repository, relative paths and linked directories cannot hold a store',t=>{
  const {root,dir}=setup(t);
  assert.throws(()=>openStore(resolve('services'),{create:true}),/repository/);
  assert.throws(()=>openStore('relative',{create:true}),/absolute/);
  const link=join(root,'link');
  symlinkSync(dir,link,'junction');
  assert.throws(()=>openStore(link),/directory link/);
});

test('photo, re-review and correction replay preserve the original score',t=>{
  const {store,create,submit,approve,command}=setup(t);
  for (const event of [create,submit,approve]) store.append(event);
  const photo=command('photo',{studentKey:id(1),assignmentId:id(2),attemptId:id(40),
    photo:{eventId:id(777),evidenceRef:id(778),receivedAt:'2026-01-05T10:00:00Z',sha256:'b'.repeat(64)}},3);
  store.append(photo);
  const prev=approve.payload.review;
  const review={...prev,id:id(810),supersedes:prev.id,revision:2,evidenceRefs:[id(778)],
    approvedAt:'2026-01-05T12:00:00Z',solutionVerdict:'incorrect'};
  delete review.criterionScores;
  const correction=command('approve',{review,expectedRevision:1,confirmedBy:id(4)},4);
  store.append(correction);
  assert.equal(store.append(correction).changed,false);
  assert.equal(summarize(store.read(id(2),3).snapshot).solution.value,1);
  assert.equal(summarize(store.read(id(2)).snapshot).solution.value,0);
  assert.equal(store.status().events,5);
});

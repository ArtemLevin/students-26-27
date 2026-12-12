import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openStore,restore } from '../persistence/store.mjs';
import { golden,id } from '../../../contracts/homework-analytics-v1/fixtures/golden.mjs';
import { render } from '../../../pipeline/homework/render-fixture.mjs';
import { summarize } from '../../../shared/homework/metrics.mjs';

const fixture=new URL('../../../contracts/homework-analytics-v1/fixtures/checklist-input.json',import.meta.url);
const lines=['Тренировочный блок','02.01.2026','1) Найдите 12 − 5',
  '03.01.2026','1) Найдите 7 + 4','Ответы','7 и 11'];
const pdf=render(lines);
const issuedAt='2026-01-01T10:00:00+03:00';
const confirm=p=>({checklistId:p.checklistId,teacherKey:id(4),fingerprint:p.fingerprint,issuedAt});

function setup(t,legacy=false) {
  const root=mkdtempSync(join(tmpdir(),'haos-pack-'));
  const dir=join(root,'active');
  // Windows locks an open SQLite file. Always close before removing its directory.
  let store;
  t.after(()=>{
    store?.close();
    rmSync(root,{recursive:true,force:true,maxRetries:3});
  });
  const file=join(dir,'homework.sqlite');
  if (legacy) {
    mkdirSync(dir,{mode:0o700});
    writeFileSync(file,'',{mode:0o600});
    const old=new DatabaseSync(file);
    old.exec(readFileSync(new URL('../persistence/001.sql',import.meta.url),'utf8'));
    old.close();
  }
  store=openStore(dir,{create:!legacy});
  return {store,file,dir,root,input:JSON.parse(readFileSync(fixture))};
}

test('two-day preparation is inert, issue is atomic, replay and restore preserve IDs',async t=>{
  const {store,input,root}=setup(t);
  const p=store.prepare(input,pdf);
  assert.equal(p.verification.status,'text_verified');
  assert.equal(store.status().assignments,0);
  assert.deepEqual(store.prepare(input,pdf),p);
  assert.equal(p.days[1].dueAt,null);
  assert.throws(()=>store.issuedPack(p.checklistId));
  assert.equal(store.issue(confirm(p),pdf).changed,true);
  assert.equal(store.issue(confirm(p),pdf).changed,false);
  assert.equal(store.prepare(input,pdf).issued,true);
  const days=store.issuedPack(p.checklistId);
  assert.equal(days[0].assignment.issuedAt,issuedAt);
  assert.equal(summarize(days[0]).assigned,1);
  assert.equal(summarize(days[1]).assigned,0);
  assert.equal(summarize(days[1]).optional,1);
  assert.deepEqual({...store.status()},{assignments:2,events:2,pending:2});
  const backup=join(root,'backup'), target=join(root,'restored');
  const hash=await store.backupTo(backup);
  restore(backup,target,hash);
  const other=openStore(target);
  try {
    assert.deepEqual(other.issuedPack(p.checklistId),days);
    assert.equal(other.issue(confirm(p),pdf).changed,false);
  } finally { other.close(); }
});

test('amendment requires current fingerprint, previous PDF cannot be issued',t=>{
  const {store,input}=setup(t);
  const p=store.prepare(input,pdf);
  input.blocks[0].dueAt='2026-01-02T12:00:00Z';
  assert.throws(()=>store.prepare(input,pdf));
  const next=store.prepare(input,pdf,p.fingerprint);
  assert.equal(next.revision,2);
  assert.throws(()=>store.issue(confirm(p),pdf),/stale/);
  assert.throws(()=>store.issue(confirm(next),Buffer.concat([pdf,Buffer.from(' ')])),/changed/);
  store.issue(confirm(next),pdf);
  input.blocks[0].dueAt='2026-01-02T13:00:00Z';
  assert.throws(()=>store.prepare(input,pdf,next.fingerprint));
  store.verify();
});

test('second day failure leaves draft, no assignments, audit or pending rows',t=>{
  const {file,store,input}=setup(t);
  const p=store.prepare(input,pdf);
  const external=new DatabaseSync(file);
  try {
    external.exec("CREATE TRIGGER stop_day BEFORE INSERT ON checklist_days WHEN NEW.day_index=1 BEGIN SELECT RAISE(ABORT,'day two'); END;");
    assert.throws(()=>store.issue(confirm(p),pdf),/day two/);
    assert.equal(store.inspect(p.checklistId).issued,false);
    assert.deepEqual({...store.status()},{assignments:0,events:0,pending:0});
    external.exec('DROP TRIGGER stop_day');
    assert.equal(store.issue(confirm(p),pdf).changed,true);
  } finally { external.close(); }
});

test('visual review cannot be silently bypassed',t=>{
  const {store,input}=setup(t);
  input.hasFigures=true;
  const p=store.prepare(input,pdf);
  assert.equal(p.verification.reason,'visual_math');
  assert.throws(()=>store.issue(confirm(p),pdf),/visual review/);
  store.issue({...confirm(p),visualReason:'Рисунки и условия сверены'},pdf);
  assert.equal(store.status().assignments,2);
});

test('legacy migration requires verified backup and preserves existing records',async t=>{
  const {store,input,root}=setup(t,true);
  const {assignment,asOf}=golden();
  store.append({kind:'create',payload:assignment,at:asOf,actor:id(4),eventId:id(900),
    assignmentId:assignment.id,expectedVersion:0});
  assert.throws(()=>store.prepare(input,pdf),/migration/);
  const dir=join(root,'backup');
  await assert.rejects(()=>store.migrate('relative'));
  assert.throws(()=>store.prepare(input,pdf),/migration/);
  const result=await store.migrate(dir);
  assert.equal(result.version,3);
  assert.equal((await store.migrate(dir)).changed,false);
  assert.deepEqual(store.read(assignment.id).snapshot.assignment,assignment);
  store.prepare(input,pdf);
  const target=join(root,'rollback');
  restore(dir,target,result.backupHash);
  const old=openStore(target);
  try {
    assert.deepEqual(old.read(assignment.id),store.read(assignment.id));
    assert.throws(()=>old.prepare(input,pdf),/migration/);
  } finally {old.close();}
});

test('CLI round trip does not print statements or student identity',t=>{
  const {root,dir}=setup(t);
  const env={...process.env,HAOS_HOME:dir,HAOS_INPUT:fileURLToPath(fixture),HAOS_PDF:join(root,'sample.pdf')};
  writeFileSync(env.HAOS_PDF,pdf);
  const run=action=>{
    const r=spawnSync(process.execPath,[fileURLToPath(new URL('../cli.mjs',import.meta.url)),action],{env,encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
    assert.ok(!r.stdout.includes('Найдите') && !r.stdout.includes(id(1)));
    return JSON.parse(r.stdout);
  };
  const draft=run('prepare');
  env.HAOS_CHECKLIST=draft.checklistId;
  assert.deepEqual(run('inspect'),draft);
  env.HAOS_INPUT=join(root,'issue.json');
  writeFileSync(env.HAOS_INPUT,JSON.stringify(confirm(draft)));
  assert.equal(run('issue').changed,true);
  assert.equal(run('verify').assignments,2);
});

for (const [label,edit] of Object.entries({
  future:c=>c.issuedAt='2099-01-01T00:00:00Z',
  afterDeadline:c=>c.issuedAt='2026-01-03T00:00:00Z',
  teacher:c=>c.teacherKey=id(100),
  missingTimestamp:c=>delete c.issuedAt
})) test('reject '+label,t=>{
  const {store,input}=setup(t);
  const c=confirm(store.prepare(input,pdf));
  edit(c);
  assert.throws(()=>store.issue(c,pdf));
  assert.equal(store.status().events,0);
});

test('corrupt stored PDF stops both issuance and backup verification',async t=>{
  const {file,store,input,root}=setup(t);
  const c=confirm(store.prepare(input,pdf));
  const other=new DatabaseSync(file);
  try { other.exec("UPDATE checklist_versions SET pdf=x'00'"); } finally { other.close(); }
  assert.throws(()=>store.issue(c,pdf),/PDF changed/);
  assert.throws(()=>store.verify(),/invalid checklist/);
  await assert.rejects(()=>store.backupTo(join(root,'copy')),/invalid checklist/);
  assert.equal(store.status().assignments,0);
});

test('missing exercise and doubled day never reach storage',t=>{
  const {store,input}=setup(t);
  input.blocks[1].practiceDate=input.blocks[0].practiceDate;
  assert.throws(()=>store.prepare(input,pdf));
  input.blocks[1].practiceDate='2026-01-03';
  input.blocks[1].tasks=[];
  assert.throws(()=>store.prepare(input,pdf));
  assert.equal(store.inspect(input.plan.checklistId),null);
});

test('a PDF mismatch leaves the assignment pending',t=>{
  const {store,input}=setup(t);
  input.blocks[0].tasks[0].statement='Найдите 12 + 5';
  const p=store.prepare(input,pdf);
  assert.equal(p.verification.reason,'row');
  assert.throws(()=>store.issue(confirm(p),pdf),/visual review/);
  assert.equal(store.status().assignments,0);
});

test('private checklist binding preserves plan and blocks and rejects cross-pupil reuse',async()=>{
  const {bindChecklist}=await import('../prompt.mjs');
  const doc=JSON.parse(readFileSync(new URL(
    '../../../contracts/homework-analytics-v1/fixtures/checklist-input.json',import.meta.url)));
  const {teacherKey,timezone,plan:{studentKey,checklistId}}=doc;
  const draft=structuredClone(doc);
  draft.teacherKey=draft.timezone=draft.plan.studentKey=draft.plan.checklistId=null;
  assert.deepEqual(bindChecklist(draft,{teacherKey,studentKey,timezone,checklistId}),doc);
  assert.throws(()=>bindChecklist(doc,{teacherKey,studentKey:teacherKey,timezone,checklistId}));
  assert.equal(draft.plan.checklistId,null);
});

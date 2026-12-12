import {worksheet,toDraft} from '../prompt.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openStore,restore } from '../persistence/store.mjs';
import { golden,id } from '../../../contracts/homework-analytics-v1/fixtures/golden.mjs';
import { render } from '../../../pipeline/homework/render-fixture.mjs';
import { summarize } from '../../../shared/homework/metrics.mjs';

const pdf=render(['Тренировочный блок','02.01.2026','1) Найдите 12 − 5',
  '03.01.2026','1) Найдите 7 + 4','Ответы','7 и 11']);
const teacherKey=id(4), approvedAt='2026-01-05T12:00:00Z';

function setup(t,{unreadable=false,submit=true}={}) {
  const root=mkdtempSync(join(tmpdir(),'haos-review-'));
  const dir=join(root,'active');
  const store=openStore(dir,{create:true});
  t.after(()=>{ store.close(); rmSync(root,{recursive:true,force:true,maxRetries:3}); });
  const input=JSON.parse(readFileSync(new URL(
    '../../../contracts/homework-analytics-v1/fixtures/checklist-input.json',import.meta.url)));
  input.blocks[1].tasks[0].obligation='required';
  const p=store.prepare(input,pdf);
  store.issue({teacherKey,checklistId:p.checklistId,fingerprint:p.fingerprint,
    issuedAt:'2026-01-01T10:00:00Z'},pdf);
  const days=store.issuedPack(p.checklistId);
  const commands=[],proposals=[];
  const groups=days.map(({assignment:a},i)=>{
    const payload=golden().submissions[i];
    const itemId=a.items[0].id;
    payload.assignmentId=a.id;
    payload.attempts[0].itemId=itemId;
    if (i===1 && unreadable) payload.attempts[0].workState='unreadable';
    const command={kind:'submit',at:'2026-01-04T10:00:00Z',actor:teacherKey,
      eventId:id(100+i),assignmentId:a.id,expectedVersion:1,payload};
    commands.push(command);
    if (submit) store.append(command);
    if (i===0) proposals.push({itemId,answerVerdict:'correct',solutionVerdict:'correct',
      criterionScores:golden().reviews[0].criterionScores});
    return {assignmentId:a.id,revision:1,observations:[{itemId,attemptId:payload.attempts[0].id,
      status:i===0?'CORRECT':unreadable?'UNREADABLE':'CORRECT_ANSWER_WRONG_REASONING',
      evidenceRef:payload.attachmentRefs[0],locator:'Страница 1, строка 2'}]};
  });
  const draft={version:1,batchId:id(300),studentKey:id(1),groups,unmatchedEvidenceRefs:[id(900)]};
  const upload={teacherKey,draft,proposals};
  const decisions=groups.map(({observations:[o]},i)=>({itemId:o.itemId,mathChecked:true,
    ...(i===0?{useProposal:true}:{answerVerdict:'correct',solutionVerdict:'incorrect'})}));
  const approval=({fingerprint,batchId},selected=decisions)=>({
    fingerprint,batchId,teacherKey,approvedAt,decisions:selected});
  return {store,dir,root,upload,approval,decisions,commands,inbox:store.inbox};
}

test('preview, import, subset confirmation, retry, second day and full backup recovery',async t=>{
  const {store,root,inbox,upload,approval,decisions}=setup(t);
  const before=store.status();
  const dry=inbox.preview(upload);
  assert.throws(()=>inbox.inspect(dry.batchId));
  const result=inbox.importDraft(upload);
  assert.equal(result.fingerprint,dry.fingerprint);
  assert.equal(inbox.importDraft(upload).changed,false);
  assert.deepEqual(store.status(),before);
  assert.equal(result.unmatchedEvidenceRefs.length,1);
  assert.equal(result.rows[0].reportCandidate,false);
  assert.equal(summarize(store.read(result.rows[0].assignmentId).snapshot).quality.value,null);
  const first=approval(result,[decisions[0]]);
  const r=inbox.approve(first);
  assert.equal(r.changed,1);
  assert.equal(r.metrics[0].quality.value,1);
  assert.equal(inbox.approve(first).changed,0);
  assert.deepEqual(inbox.inspect(result.batchId).rows.map(r=>r.state),['approved','pending']);
  const backup=join(root,'backup'),target=join(root,'recovered');
  const hash=await store.backupTo(backup);
  restore(backup,target,hash);
  const other=openStore(target);
  try {
    assert.deepEqual(other.inbox.inspect(result.batchId),inbox.inspect(result.batchId));
    const resumed=other.inbox.approve(approval(result));
    assert.equal(resumed.changed,1);
    assert.equal(resumed.metrics[1].accuracy.value,1);
    assert.equal(resumed.metrics[1].solution.value,0);
    assert.equal(resumed.metrics[1].quality.value,null);
    other.verify();
  } finally {other.close();}
});

test('second decision failure rolls back the first approval and all audit events',t=>{
  const {store,inbox,upload,approval}=setup(t);
  const batch=inbox.importDraft(upload);
  const req=approval(batch);
  req.decisions[1].answerVerdict='incorrect';
  const before=store.status();
  assert.throws(()=>inbox.approve(req),/answer conflict/);
  assert.deepEqual(store.status(),before);
  assert.deepEqual(inbox.inspect(batch.batchId).rows.map(r=>r.state),['pending','pending']);
});

test('competing drafts require resolution, stale batch cannot overwrite accepted revision',t=>{
  const {inbox,upload,approval,decisions,store}=setup(t);
  const old=inbox.importDraft(upload);
  const other=structuredClone(upload);
  other.draft.batchId=id(301);
  other.draft.groups[0].observations[0].status='INCORRECT';
  other.proposals=[];
  const next=inbox.importDraft(other);
  assert.equal(next.rows[0].state,'conflict');
  const pick=approval(old,[decisions[0]]);
  assert.throws(()=>inbox.approve(pick),/resolution/);
  pick.decisions[0].resolution='Проверена исходная запись';
  inbox.approve(pick);
  assert.equal(inbox.inspect(next.batchId).rows[0].state,'stale');
  assert.throws(()=>inbox.approve(approval(next)),/stale/);
  other.draft.batchId=id(302);
  const fresh=inbox.importDraft(other);
  const revised=approval(fresh,[{itemId:decisions[0].itemId,mathChecked:true,
    answerVerdict:'incorrect',solutionVerdict:'incorrect'}]);
  assert.equal(inbox.approve(revised).metrics[0].accuracy.value,0);
  const snapshot=store.read(old.rows[0].assignmentId).snapshot;
  assert.deepEqual(snapshot.reviews.map(r=>r.status),['superseded','approved']);
  assert.equal(summarize(snapshot).reviewCoverage.numerator,1);
  store.verify();
});

test('unreadable and absent material never become grades',t=>{
  const {inbox,upload,approval,decisions}=setup(t,{unreadable:true});
  upload.draft.groups[0].observations=[];
  upload.proposals=[];
  const r=inbox.importDraft(upload);
  assert.deepEqual(r.rows.map(x=>x.state),['unknown','clarify']);
  for (const d of decisions) assert.throws(()=>inbox.approve(approval(r,[d])),/unavailable/);
});

test('CLI submission → dry run → review → approval omits private contents',t=>{
  const {root,dir,upload,commands,approval}=setup(t,{submit:false});
  const env={...process.env,HAOS_HOME:dir,HAOS_INPUT:join(root,'input.json')};
  function run(action,data) {
    writeFileSync(env.HAOS_INPUT,JSON.stringify(data));
    const r=spawnSync(process.execPath,[fileURLToPath(new URL('../cli.mjs',import.meta.url)),action],
      {env,encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
    for(const secret of [id(1),'Страница','Найдите','Синтетический']) assert.ok(!r.stdout.includes(secret));
    return JSON.parse(r.stdout);
  }
  for(const cmd of commands) run('submission',cmd);
  env.HAOS_CHECKLIST=id(99);
  const context=run('review-context',{});
  const exported=JSON.parse(readFileSync(join(dir,context.file)));
  assert.equal(exported.days[0].attempts[0].attemptId,commands[0].payload.attempts[0].id);
  assert.equal(exported.days[0].version,2);
  assert.ok(!('reviews' in exported.days[0]));
  const dry=run('review-preview',upload);
  const batch=run('review-import',upload);
  assert.equal(batch.fingerprint,dry.fingerprint);
  env.HAOS_BATCH=batch.batchId;
  assert.equal(run('review-inspect',{}).rows[0].state,'pending');
  assert.equal(run('review-approve',approval(batch)).changed,2);
  assert.equal(run('review-inspect',{}).rows[1].state,'approved');
  const sheet=exported.worksheet;
  assert.equal(sheet.rows.length,2);
  assert.ok(sheet.rows.every(r=>r.status==='UNKNOWN'));
  Object.assign(sheet.rows[0],upload.draft.groups[0].observations[0],{
    answerVerdict:'correct',solutionVerdict:'correct'
  });
  const worksheetPreview=run('review-preview',sheet);
  assert.deepEqual(worksheetPreview.rows.map(r=>r.state),['preview','unknown']);
  assert.equal(run('review-import',sheet).fingerprint,worksheetPreview.fingerprint);
  assert.equal(run('review-import',sheet).changed,false);

});

test('integrity check detects changed source',t=>{
  const {store,inbox,dir,upload}=setup(t);
  const r=inbox.importDraft(upload);
  const db=new DatabaseSync(join(dir,'homework.sqlite'));
  try {db.exec("UPDATE review_batches SET source='{}'");} finally {db.close();}
  assert.throws(()=>store.verify());
  assert.throws(()=>inbox.inspect(r.batchId));
});

for (const [label,edit] of Object.entries({
  student:u=>u.draft.studentKey=id(500),
  reviewer:u=>u.teacherKey=id(501),
  evidence:u=>u.draft.groups[0].observations[0].evidenceRef=id(61),
  unissued:u=>u.draft.groups[0].assignmentId=id(999),
  mixed:u=>u.draft.groups[0].revision=2,
  invalidProposal:u=>u.proposals[0].solutionVerdict='incorrect',
  injection:u=>u.draft.approvedAt=approvedAt
})) test('reject import '+label,t=>{
  const {inbox,upload}=setup(t);
  edit(upload);
  assert.throws(()=>inbox.importDraft(upload));
  assert.throws(()=>inbox.inspect(upload.draft.batchId));
});

for (const [label,edit] of Object.entries({
  missingCheck:d=>delete d.decisions[0].mathChecked,
  altered:d=>d.fingerprint='bad',
  wrongTeacher:d=>d.teacherKey=id(500),
  future:d=>d.approvedAt='2099-01-01T00:00:00Z',
  duplicate:d=>d.decisions.push(d.decisions[0]),
  empty:d=>d.decisions=[],
  unbound:d=>d.decisions[1].useProposal=true
})) test('reject approval '+label,t=>{
  const {inbox,upload,approval}=setup(t);
  const req=approval(inbox.importDraft(upload));
  edit(req);
  assert.throws(()=>inbox.approve(req));
});

test('late photo invalidates only the affected pending row',t=>{
  const {store,inbox,upload,approval,decisions}=setup(t);
  const b=inbox.importDraft(upload);
  const {assignmentId,observation}=b.rows[0];
  store.append({kind:'photo',actor:teacherKey,eventId:id(550),assignmentId,
    expectedVersion:2,at:'2026-01-05T11:00:00Z',
    payload:{studentKey:id(1),assignmentId,attemptId:observation.attemptId,
      photo:{eventId:id(551),evidenceRef:id(552),sha256:'c'.repeat(64),receivedAt:'2026-01-05T10:00:00Z'}}});
  assert.deepEqual(inbox.inspect(b.batchId).rows.map(r=>r.state),['stale','pending']);
  assert.throws(()=>inbox.approve(approval(b)),/stale/);
  assert.equal(inbox.approve(approval(b,[decisions[1]])).changed,1);
});

test('same batch id with changed proposal is rejected, approval cannot rewrite history',t=>{
  const {inbox,upload,approval}=setup(t);
  const b=inbox.importDraft(upload);
  upload.proposals[0].criterionScores.method.score=50;
  assert.throws(()=>inbox.importDraft(upload),/batch id conflict/);
  const request=approval(b);
  inbox.approve(request);
  request.decisions[1].solutionVerdict='partial';
  assert.throws(()=>inbox.approve(request),/decision conflict/);
});

test('version 2 upgrade retains issued days and backs up original schema',async t=>{
  const {store,dir,root,upload}=setup(t);
  const file=join(dir,'homework.sqlite');
  const db=new DatabaseSync(file);
  try {
    db.exec('DROP TABLE review_decisions; DROP TABLE review_candidates; DROP TABLE review_batches; PRAGMA user_version=2');
  } finally {db.close();}
  assert.throws(()=>store.inbox.importDraft(upload),/migration/);
  const backup=join(root,'pre-v3');
  const result=await store.migrate(backup);
  assert.equal(result.version,3);
  assert.equal(store.inbox.importDraft(upload).changed,true);
  const target=join(root,'old');
  restore(backup,target,result.backupHash);
  const prior=openStore(target);
  try {
    assert.equal(prior.issuedPack(id(99)).length,2);
    assert.throws(()=>prior.inbox.importDraft(upload),/migration/);
  } finally {prior.close();}
});

test('different score proposals for the same verdict require explanation',t=>{
  const {store,inbox,upload,approval,decisions}=setup(t);
  const a=inbox.importDraft(upload);
  upload.draft.batchId=id(777);
  upload.proposals[0].criterionScores.presentation.score=75;
  const b=inbox.importDraft(upload);
  assert.equal(b.rows[0].state,'conflict');
  assert.equal(inbox.inspect(a.batchId).rows[0].state,'conflict');
  assert.throws(()=>inbox.approve(approval(b,[decisions[0]])),/resolution/);
  const r=inbox.approve(approval(b,[{...decisions[0],resolution:'Повторно проверено оформление'}]));
  assert.equal(r.metrics[0].quality.value,.975);
  store.verify();
});

function filled(store,upload){
  const pack=store.issuedPack(id(99));
  const form=worksheet(pack.map(({manifest})=>({manifest,teacherKey,studentKey:id(1)})));
  form.rows.forEach((row,i)=>Object.assign(row,upload.draft.groups[i].observations[0],{
    answerVerdict:'correct',solutionVerdict:i?'incorrect':'correct'
  }));
  form.rows[1].error={code:'ALG-SIGN',severity:'major',confidence:1,note:'Знак при переносе'};
  return {pack,form};
}

test('worksheet through PDF registration, both verdicts, inbox replay and teacher approval',t=>{
  const {store,upload,approval}=setup(t);
  const {pack,form}=filled(store,upload);
  const convert=()=>toDraft(form,pack);
  const preview=store.inbox.preview(convert());
  assert.equal(preview.rows.length,2);
  const batch=store.inbox.importDraft(convert());
  assert.equal(batch.fingerprint,preview.fingerprint);
  assert.equal(store.inbox.importDraft(convert()).changed,false);
  assert.equal(store.inbox.inspect(form.batchId).rows[1].proposal.errors[0].taxonomyCode,'ALG-SIGN');
  const decision=approval(batch);
  decision.decisions=decision.decisions.map(({itemId})=>({itemId,mathChecked:true,useProposal:true}));
  assert.equal(store.inbox.approve(decision).changed,2);
  store.verify();
});

test('missing, extra, wrong student, stale and pre-approved rows fail closed',t=>{
  const {store,upload}=setup(t);
  const {pack,form}=filled(store,upload);
  for(const mutate of [s=>s.rows.pop(),s=>s.rows.push(s.rows[0]),s=>s.studentKey=id(100),
      s=>s.rows[0].revision++,s=>s.rows[0].mathChecked=true,s=>s.rows[1].error.code='invented',
      s=>s.rows[0].evidenceRef=id(800),s=>s.rows[0].status='UNREADABLE']){
    const s=structuredClone(form);mutate(s);
    assert.throws(()=>store.inbox.preview(toDraft(s,pack)));
  }
});

test('unknown and absent do not generate grades or fictitious submissions',t=>{
  const {store}=setup(t,{submit:false});
  const pack=store.issuedPack(id(99));
  const form=worksheet(pack.map(({manifest})=>({manifest,teacherKey,studentKey:id(1)})));
  Object.assign(form.rows[0],{status:'NOT_PRESENTED',locator:'Задание 1',evidenceRef:id(99)});
  const packet=toDraft(form,pack);
  assert.deepEqual(packet.proposals,[]);
  assert.deepEqual(store.inbox.importDraft(packet).rows.map(r=>r.state),['clarify','unknown']);
});

test('all correct rows reach the inbox even when no student report is produced',t=>{
  const {store,upload}=setup(t);
  const {form,pack}=filled(store,upload);
  delete form.rows[1].error;
  Object.assign(form.rows[1],{status:'CORRECT',solutionVerdict:'correct'});
  const result=store.inbox.importDraft(toDraft(form,pack));
  assert.equal(result.rows.length,2);
  assert.ok(result.rows.every(r=>!r.reportCandidate&&r.state==='pending'));
});

import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import {worksheet,toDraft,bindChecklist} from './prompt.mjs';
import { openStore, restore } from './persistence/store.mjs';

// Paths stay in the local environment. Never dump SQLite error text or payloads.
const {HAOS_HOME,HAOS_BACKUP,HAOS_RESTORE,HAOS_SHA256,HAOS_INPUT,HAOS_PDF,
  HAOS_EXPECTED,HAOS_CHECKLIST}=process.env;
const action=process.argv[2];

function load(path,mb) {
  const stat=statSync(path);
  if (!stat.isFile() || stat.size>mb*1024*1024) throw Error();
  return readFileSync(path);
}

// Do not send free-form comments, statements, student IDs or evidence to stdout.
function summary({batchId,fingerprint,changed,rows,unmatchedEvidenceRefs}) {
  return {batchId,fingerprint,changed,unmatched:unmatchedEvidenceRefs.length,
    rows:rows.map(({itemId,state,observation,proposal})=>({itemId,
      state:state ?? (observation?'preview':'unknown'),status:observation?.status,
      ...(state && {hasProposal:Boolean(proposal)})}))};
}

async function run() {
  if (action==='restore') {
    restore(HAOS_BACKUP,HAOS_RESTORE,HAOS_SHA256);
    return 'Verified restore complete';
  }
  const reviewCommands=['review-context','submission','supplement','review-preview','review-import','review-inspect','review-approve'];
  if (![...reviewCommands,'init','status','verify','backup','migrate','bind-checklist','prepare','issue','inspect'].includes(action))
    throw Error();
  const store=openStore(HAOS_HOME,{create:action==='init'});
  try {
    if (action==='backup') return await store.backupTo(HAOS_BACKUP);
    if (action==='migrate') return await store.migrate(HAOS_BACKUP);
    if (reviewCommands.includes(action)) {
      if (action==='review-context') {
        // Keep this private file separate from public lesson and review artifacts.
        const days=store.issuedPack(HAOS_CHECKLIST).map(({assignment:a,manifest,submissions})=>({
          manifest,version:store.read(a.id).version,studentKey:a.studentKey,teacherKey:a.createdBy,
          obligations:a.items.map(({id,obligation})=>({itemId:id,obligation})),
          attempts:submissions.flatMap(s=>s.attempts.map(t=>({
            itemId:t.itemId,attemptId:t.id,attemptNo:t.attemptNo,workState:t.workState,
            evidenceRefs:[...s.attachmentRefs,...(t.supplements ?? []).map(p=>p.evidenceRef)]
          })))
        }));
        const file='review-context-'+randomUUID()+'.json';
        writeFileSync(join(HAOS_HOME,file),JSON.stringify({version:1,days,worksheet:worksheet(days)}),{flag:'wx',mode:0o600});
        return {file,days:days.length};
      }
      if (action==='review-inspect') return summary(store.inbox.inspect(process.env.HAOS_BATCH));
      const data=JSON.parse(load(HAOS_INPUT,4).toString('utf8').replace(/^\uFEFF/,''));
      if (action==='submission' || action==='supplement') {
        if (data.kind!==(action==='submission'?'submit':'photo')) throw Error();
        const current=store.read(data.assignmentId);
        if (!current || data.actor!==current.snapshot.assignment.createdBy) throw Error();
        return store.append(data);
      }
      if (action==='review-approve') {
        const {changed,metrics}=store.inbox.approve(data);
        return {changed,updated:metrics.map(m=>({assignmentId:m.assignmentId,coverage:m.reviewCoverage.value,
          quality:m.quality.value,scored:m.scoreCoverage.numerator,reviewed:m.reviewCoverage.numerator,
          attempted:m.attempted.numerator,assigned:m.assigned,accuracy:m.accuracy.value,solution:m.solution.value}))};
      }
      const packet=data.format==='haos-review-1'?toDraft(data,store.issuedPack(data.checklistId)):data;
      return summary(action==='review-import' ? store.inbox.importDraft(packet) : store.inbox.preview(packet));
    }
    if (action==='bind-checklist') {
      const input=JSON.parse(load(HAOS_INPUT,4).toString('utf8').replace(/^\uFEFF/,''));
      const bound=bindChecklist(input,{teacherKey:process.env.HAOS_TEACHER,
        studentKey:process.env.HAOS_STUDENT,timezone:process.env.HAOS_ZONE,
        checklistId:HAOS_CHECKLIST});
      const file='checklist-bound-'+randomUUID()+'.json';
      writeFileSync(join(HAOS_HOME,file),JSON.stringify(bound),{flag:'wx',mode:0o600});
      return {file};
    }
    if (action==='inspect') {
      const row=store.inspect(HAOS_CHECKLIST);
      if (!row) throw Error();
      return row;
    }
    if (action==='prepare' || action==='issue') {
      const input=JSON.parse(load(HAOS_INPUT,4).toString('utf8').replace(/^\uFEFF/,''));
      const pdf=load(HAOS_PDF,32);
      return action==='prepare' ? store.prepare(input,pdf,HAOS_EXPECTED) : store.issue(input,pdf);
    }
    if (action==='verify') store.verify();
    return store.status();
  } finally { store.close(); }
}

try {
  const result=await run();
  console.log(typeof result==='string' ? result : JSON.stringify(result));
} catch (error) {
  const reason=error.message.startsWith('HAOS review:') || error.message.startsWith('HAOS registration:') || error.message.startsWith('HAOS store:')
    ? error.message : 'Check input, command, permissions and database integrity.';
  console.error(error.code==='EEXIST' ? 'Destination already exists' : reason);
  process.exitCode=1;
}

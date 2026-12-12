import { reviewInbox } from '../reviews.mjs';
import { prepareChecklist, preview, issueCommands } from '../registration.mjs';
import { checkPack } from '../../../pipeline/homework/intake.mjs';
import { DatabaseSync, backup } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, realpathSync, mkdirSync, openSync, closeSync,
  readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSnapshot, time } from '../../../pipeline/homework/validate.mjs';
import { attachPhoto, confirmReview, recordSubmission } from '../../../pipeline/homework/reconcile.mjs';

const root=realpathSync(fileURLToPath(new URL('../../../',import.meta.url)));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function ensure(ok, reason) {
  if (!ok) throw Error('HAOS store: '+reason);
}

// The operator supplies a private absolute directory. Reject repository paths,
// including paths routed through a symlink, before creating any files.
function directory(path) {
  ensure(isAbsolute(path),'absolute directory required');
  const dir=resolve(path);
  const parent=realpathSync(resolve(dir,'..'));
  const canonical=resolve(parent,relative(resolve(dir,'..'),dir));
  const rel=relative(root,canonical);
  ensure(isAbsolute(rel) || rel==='..' || rel.startsWith('..'+sep),'repository path');
  for (let cursor=canonical; ; cursor=resolve(cursor,'..')) {
    ensure(!existsSync(join(cursor,'.git')),'repository path');
    if (cursor===resolve(cursor,'..')) break;
  }
  if (!existsSync(dir)) mkdirSync(dir,{mode:0o700});
  const info=lstatSync(dir);
  ensure(info.isDirectory() && realpathSync(dir)===canonical,'directory link');
  if (process.platform!=='win32')
    ensure(info.uid===process.getuid() && !(info.mode & 0o077),'directory permissions');
  return dir;
}

function reserve(file) {
  closeSync(openSync(file,'wx',0o600));
}

const schemaVersion = db => db.prepare('PRAGMA user_version').get().user_version;
const migrateReviews = db => db.exec(readFileSync(new URL('./003.sql',import.meta.url),'utf8'));
const migrateChecklist = db => db.exec(readFileSync(new URL('./002.sql',import.meta.url),'utf8'));

function checkDatabase(db) {
  ensure(db.prepare('PRAGMA application_id').get().application_id===1212239699 &&
    [1,2,3].includes(schemaVersion(db)),'schema mismatch');
  ensure(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok' &&
    !db.prepare('PRAGMA foreign_key_check').get(),'integrity');
}

function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const value=fn();
    db.exec('COMMIT');
    return value;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

// Only plain JSON commands are accepted. Object key order is irrelevant on retry.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value==='object') {
    ensure(Object.getPrototypeOf(value)===Object.prototype,'plain data required');
    return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  }
  ensure(value===null || ['string','boolean'].includes(typeof value) || Number.isFinite(value),'invalid JSON');
  return value;
}

function apply(previous, command) {
  const {kind,payload,at,actor}=command;
  if (!previous) {
    ensure(kind==='create','missing assignment');
    const snapshot={assignment:payload,submissions:[],reviews:[],asOf:at};
    validateSnapshot(snapshot);
    ensure(payload.id===command.assignmentId && payload.createdBy===actor,'assignment owner');
    return snapshot;
  }
  ensure(time(at)>=time(previous.asOf),'event order');
  const snapshot={...previous,asOf:at};
  let next;
  if (kind==='submit') next=recordSubmission(snapshot,payload);
  else if (kind==='photo') next=attachPhoto(snapshot,payload);
  else if (kind==='approve') {
    ensure(actor===payload.confirmedBy,'reviewer mismatch');
    next=confirmReview(snapshot,payload);
  } else throw Error('HAOS store: unknown command');
  return next===snapshot ? null : next;
}

export function openStore(path,{create=false,readOnly=false}={}) {
  ensure(!(readOnly && create),'read-only initialization');
  const file=join(directory(path),'homework.sqlite');
  if (create) reserve(file);
  const info=lstatSync(file);
  ensure(info.isFile() && info.nlink===1,'unsafe database file');
  if (process.platform!=='win32')
    ensure(info.uid===process.getuid() && !(info.mode & 0o077),'file permissions');
  const db=new DatabaseSync(file,{readOnly});
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=3000;');
    if (create) transaction(db,()=>{
      db.exec(readFileSync(new URL('./001.sql',import.meta.url),'utf8'));
      migrateChecklist(db);
      migrateReviews(db);
    });
    checkDatabase(db);
  } catch (e) {
    db.close();
    throw e;
  }

  function read(assignmentId, version) {
    const row=version===undefined
      ? db.prepare('SELECT version,snapshot FROM revisions WHERE assignment_id=? ORDER BY version DESC LIMIT 1').get(assignmentId)
      : db.prepare('SELECT version,snapshot FROM revisions WHERE assignment_id=? AND version=?').get(assignmentId,version);
    if (!row) return null;
    const snapshot=JSON.parse(row.snapshot);
    validateSnapshot(snapshot);
    return {version:row.version,snapshot};
  }

  function appendInsideTransaction(command) {
    const {eventId,actor,assignmentId,expectedVersion,at,kind}=command;
    ensure([eventId,actor,assignmentId].every(v=>typeof v==='string' && uuid.test(v)) &&
      Number.isSafeInteger(expectedVersion) && expectedVersion>=0,'command identity');
    const hash=digest(JSON.stringify(canonical(command)));
    const known=db.prepare('SELECT version,request_hash FROM audit WHERE event_id=?').get(eventId);
    if (known) {
      ensure(known.request_hash===hash,'event conflict');
      return {version:known.version,changed:false};
    }
    const previous=read(assignmentId);
    ensure((previous?.version ?? 0)===expectedVersion,'stale version');
    const next=apply(previous?.snapshot,command);
    if (!next) return {version:expectedVersion,changed:false};
    const version=expectedVersion+1;
    const a=next.assignment;
    if (!previous) db.prepare('INSERT INTO assignments VALUES(?,?,?,?)')
      .run(a.id,a.studentKey,a.subject,time(a.issuedAt));
    db.prepare('INSERT INTO revisions VALUES(?,?,?)').run(assignmentId,version,JSON.stringify(next));
    db.prepare('INSERT INTO audit VALUES(?,?,?,?,?,?,?)').run(eventId,assignmentId,version,actor,kind,time(at),hash);
    db.prepare('INSERT INTO outbox(event_id) VALUES(?)').run(eventId);
    return {version,changed:true};
  }

  function latest(checklistId) {
    ensure(schemaVersion(db)>=2,'migration required');
    return db.prepare(`SELECT v.*,i.confirmation FROM checklist_versions v
      LEFT JOIN checklist_issues i USING(checklist_id,revision)
      WHERE v.checklist_id=? ORDER BY v.revision DESC LIMIT 1`).get(checklistId);
  }

  function prepare(input,pdf,expectedFingerprint) {
    // Conversion can be slow. Compare the head again after acquiring the write lock.
    const before=latest(input.plan.checklistId);
    const revision=(before?.revision ?? 0)+1;
    const draft=prepareChecklist(input,pdf,revision);
    const id=draft.plan.checklistId;
    const document=JSON.stringify(canonical(draft));
    const hash=digest(document);
    return transaction(db,()=>{
      const current=latest(id);
      if (current) {
        const previous=JSON.parse(current.document);
        ensure(previous.plan.studentKey===input.plan.studentKey &&
          previous.plan.subject===input.plan.subject &&
          previous.snapshots[0].assignment.createdBy===input.teacherKey,'owner mismatch');
        // Compare the same contents without the allocated revision number.
        for (const {assignment,manifest} of previous.snapshots) {
          assignment.revision=revision;
          manifest.revision=revision;
        }
        if (JSON.stringify(canonical(previous))===document) return preview(current);
        ensure(!current.confirmation && current.fingerprint===expectedFingerprint &&
          revision===current.revision+1,'stale or issued checklist');
      } else ensure(!expectedFingerprint && revision===1,'missing draft');
      db.prepare('INSERT INTO checklist_versions VALUES(?,?,?,?,?)').run(id,revision,hash,document,pdf);
      return preview(latest(id));
    });
  }

  function issue(confirmation,pdf) {
    return transaction(db,()=>{
      const row=latest(confirmation.checklistId);
      ensure(row && digest(row.document)===row.fingerprint,'invalid draft');
      const commands=issueCommands(row,confirmation,pdf);
      const encoded=JSON.stringify(canonical(confirmation));
      if (row.confirmation) {
        ensure(row.confirmation===encoded,'conflicting issue');
        return {...preview(row),changed:false};
      }
      db.prepare('INSERT INTO checklist_issues VALUES(?,?,?)').run(row.checklist_id,row.revision,encoded);
      for (const [index,command] of commands.entries()) {
        ensure(appendInsideTransaction(command).changed,'assignment collision');
        db.prepare('INSERT INTO checklist_days VALUES(?,?,?)').run(row.checklist_id,index,command.assignmentId);
      }
      return {...preview(latest(row.checklist_id)),changed:true};
    });
  }

  function issuedPack(id) {
    const row=latest(id);
    ensure(row?.confirmation,'not issued');
    const {plan,snapshots}=JSON.parse(row.document);
    const days=snapshots.map(({manifest})=>({...read(manifest.assignmentId).snapshot,manifest}));
    checkPack(plan,days);
    return days;
  }

  async function backupTo(target) {
    const out=join(directory(target),'backup.sqlite');
    reserve(out);
    try {
      await backup(db,out);
      verifyFile(out);
      return digest(readFileSync(out));
    } catch(e) { unlinkSync(out); throw e; }
  }

  async function migrate(target) {
    const version=schemaVersion(db);
    if (version===3) return {version:3,changed:false};
    const stamp=()=>db.prepare('PRAGMA data_version').get().data_version;
    const start=stamp(), local=db.prepare('SELECT total_changes() AS n').get().n;
    const backupHash=await backupTo(target);
    return transaction(db,()=>{
      ensure(stamp()===start && local===db.prepare('SELECT total_changes() AS n').get().n &&
        schemaVersion(db)===version,'database changed during backup');
      if (version===1) migrateChecklist(db);
      migrateReviews(db);
      checkDatabase(db);
      return {version:3,changed:true,backupHash};
    });
  }

  function loadAssignment(id) {
    ensure(schemaVersion(db)===3,'migration required');
    const day=db.prepare('SELECT * FROM checklist_days WHERE assignment_id=?').get(id);
    ensure(day,'unissued assignment');
    const {manifest}=JSON.parse(latest(day.checklist_id).document).snapshots[day.day_index];
    return {...read(id).snapshot,manifest};
  }

  const inbox=reviewInbox({db,loadAssignment,read,append:appendInsideTransaction,
    encode:value=>JSON.stringify(canonical(value)),write:fn=>transaction(db,fn)});

  // Read an internally consistent cut without consuming the persistent outbox.
  function dashboardSource() {
    ensure(schemaVersion(db)===3,'migration required');
    db.exec('BEGIN');
    try {
      const records=db.prepare('SELECT id FROM assignments ORDER BY issued_at,id').all()
        .map(({id})=>read(id).snapshot);
      const pending=db.prepare(`SELECT DISTINCT c.assignment_id,c.item_id,c.attempt_id,c.initial_revision
        FROM review_candidates c LEFT JOIN review_decisions d USING(batch_id,item_id)
        WHERE d.event_id IS NULL AND c.status NOT IN ('NOT_PRESENTED','UNREADABLE')`).all();
      db.exec('COMMIT');
      return {records,pending};
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  if (readOnly) return {dashboardSource,close:()=>db.close()};
  return {read,prepare,issue,issuedPack,migrate,backupTo,inbox,
    inspect:id=>{const row=latest(id); return row ? preview(row) : null;},
    append:command=>transaction(db,()=>appendInsideTransaction(command)),close:()=>db.close(),
    verify:()=>verifyFile(file),
    status:()=>db.prepare(`SELECT (SELECT count(*) FROM assignments) AS assignments,
      (SELECT count(*) FROM audit) AS events,
      (SELECT count(*) FROM outbox WHERE processed=0) AS pending`).get(),
  };
}

function verifyFile(path) {
  const db=new DatabaseSync(path,{readOnly:true});
  try {
    db.exec('PRAGMA trusted_schema=OFF');
    checkDatabase(db);
    if (schemaVersion(db)>=2) {
      for (const row of db.prepare('SELECT * FROM checklist_versions').iterate()) {
        const {plan,snapshots,verification}=JSON.parse(row.document);
        ensure(digest(row.document)===row.fingerprint && digest(row.pdf)===verification.sha256 &&
          plan.checklistId===row.checklist_id && snapshots.every(s=>s.assignment.revision===row.revision),
          'invalid checklist');
        checkPack(plan,snapshots);
      }
      for (const row of db.prepare(`SELECT * FROM checklist_issues JOIN checklist_versions
          USING(checklist_id,revision)`).iterate()) {
        const commands=issueCommands(row,JSON.parse(row.confirmation),row.pdf);
        const days=db.prepare(`SELECT d.*,r.snapshot FROM checklist_days d JOIN revisions r
          USING(assignment_id) WHERE d.checklist_id=? AND r.version=1 ORDER BY day_index`).all(row.checklist_id);
        ensure(days.length===commands.length && days.every((d,i)=>d.day_index===i &&
          d.assignment_id===commands[i].assignmentId && JSON.stringify(canonical(JSON.parse(d.snapshot).assignment))===
          JSON.stringify(canonical(commands[i].payload))),'incomplete checklist');
      }
    }
    if (schemaVersion(db)===3) {
      for (const batch of db.prepare('SELECT * FROM review_batches').iterate()) {
        const {draft,proposals}=JSON.parse(batch.source);
        ensure(digest(batch.source)===batch.fingerprint && draft.batchId===batch.batch_id &&
          draft.studentKey===batch.student_key,'invalid review source');
        const expected=draft.groups.flatMap(g=>g.observations.map(o=>({...o,assignmentId:g.assignmentId})));
        const actual=db.prepare('SELECT * FROM review_candidates WHERE batch_id=?').all(batch.batch_id);
        ensure(actual.length===expected.length && actual.every(c=>{
          const p=proposals.find(p=>p.itemId===c.item_id);
          return c.suggestion_hash===(p ? digest(JSON.stringify(p)) : null) &&
            expected.some(o=>o.itemId===c.item_id && o.assignmentId===c.assignment_id &&
              o.status===c.status && (o.attemptId ?? null)===c.attempt_id);
        }),'invalid candidate');
      }
      for (const d of db.prepare(`SELECT d.*,c.assignment_id,c.attempt_id,c.initial_revision,b.source,
        a.actor,a.kind,r.snapshot FROM review_decisions d JOIN review_candidates c USING(batch_id,item_id)
        JOIN review_batches b ON b.batch_id=d.batch_id JOIN audit a ON a.event_id=d.event_id JOIN revisions r
        ON r.assignment_id=a.assignment_id AND r.version=a.version`).iterate()) {
        const {decision,teacherKey,approvedAt}=JSON.parse(d.decision);
        const assessment=decision.useProposal ? JSON.parse(d.source).proposals.find(p=>p.itemId===d.item_id) : decision;
        const snapshot=JSON.parse(d.snapshot);
        const review=snapshot.reviews.find(r=>r.attemptId===d.attempt_id && r.revision===d.initial_revision+1);
        ensure(d.kind==='approve' && teacherKey===d.actor && snapshot.assignment.id===d.assignment_id &&
          decision.itemId===d.item_id && decision.mathChecked===true && review?.approvedAt===approvedAt &&
          review.answerVerdict===assessment.answerVerdict && review.solutionVerdict===assessment.solutionVerdict &&
          JSON.stringify(canonical(review.criterionScores ?? null))===JSON.stringify(assessment.criterionScores ?? null) &&
          JSON.stringify(canonical(review.errors))===JSON.stringify(assessment.errors ?? []),
          'invalid review decision');
      }
    }
    const rows=db.prepare(`SELECT r.assignment_id, r.version, r.snapshot, a.student_key, a.subject,
      e.event_id, o.processed FROM revisions r JOIN assignments a ON a.id=r.assignment_id
      LEFT JOIN audit e USING(assignment_id,version) LEFT JOIN outbox o USING(event_id)
      ORDER BY r.assignment_id,r.version`);
    let previous, version=0;
    for (const row of rows.iterate()) {
      if (previous!==row.assignment_id) version=0;
      previous=row.assignment_id;
      const snapshot=JSON.parse(row.snapshot);
      validateSnapshot(snapshot);
      const a=snapshot.assignment;
      ensure(row.version===++version && a.id===row.assignment_id &&
        a.studentKey===row.student_key && a.subject===row.subject && row.event_id &&
        row.processed!==null,'incomplete history');
    }
  } finally { db.close(); }
}

// Restore only to a new file. The expected digest comes from a trusted record.
export function restore(source,target,expectedDigest) {
  const file=join(directory(source),'backup.sqlite');
  ensure(lstatSync(file).isFile(),'backup link');
  const bytes=readFileSync(file);
  ensure(digest(bytes)===expectedDigest,'backup checksum');
  const out=join(directory(target),'homework.sqlite');
  writeFileSync(out,bytes,{flag:'wx',mode:0o600});
  try { verifyFile(out); } catch(e) { unlinkSync(out); throw e; }
}

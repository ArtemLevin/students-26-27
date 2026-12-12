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

function checkDatabase(db) {
  ensure(db.prepare('PRAGMA application_id').get().application_id===1212239699 &&
    db.prepare('PRAGMA user_version').get().user_version===1,'schema mismatch');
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

export function openStore(path,{create=false}={}) {
  const file=join(directory(path),'homework.sqlite');
  if (create) reserve(file);
  const info=lstatSync(file);
  ensure(info.isFile() && info.nlink===1,'unsafe database file');
  if (process.platform!=='win32')
    ensure(info.uid===process.getuid() && !(info.mode & 0o077),'file permissions');
  const db=new DatabaseSync(file);
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=3000;');
    if (create) transaction(db,()=>db.exec(readFileSync(new URL('./001.sql',import.meta.url),'utf8')));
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

  function append(command) {
    const {eventId,actor,assignmentId,expectedVersion,at,kind}=command;
    ensure([eventId,actor,assignmentId].every(v=>typeof v==='string' && uuid.test(v)) &&
      Number.isSafeInteger(expectedVersion) && expectedVersion>=0,'command identity');
    const hash=digest(JSON.stringify(canonical(command)));
    return transaction(db,()=>{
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
    });
  }

  return {read,append,close:()=>db.close(),
    verify:()=>verifyFile(file),
    status:()=>db.prepare(`SELECT (SELECT count(*) FROM assignments) AS assignments,
      (SELECT count(*) FROM audit) AS events,
      (SELECT count(*) FROM outbox WHERE processed=0) AS pending`).get(),
    async backupTo(target) {
      const out=join(directory(target),'backup.sqlite');
      reserve(out);
      try {
        await backup(db,out);
        verifyFile(out);
        return digest(readFileSync(out));
      } catch(e) { unlinkSync(out); throw e; }
    }
  };
}

function verifyFile(path) {
  const db=new DatabaseSync(path,{readOnly:true});
  try {
    db.exec('PRAGMA trusted_schema=OFF');
    checkDatabase(db);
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

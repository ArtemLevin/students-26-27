import { readFileSync, statSync } from 'node:fs';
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

async function run() {
  if (action==='restore') {
    restore(HAOS_BACKUP,HAOS_RESTORE,HAOS_SHA256);
    return 'Verified restore complete';
  }
  if (!['init','status','verify','backup','migrate','prepare','issue','inspect'].includes(action))
    throw Error();
  const store=openStore(HAOS_HOME,{create:action==='init'});
  try {
    if (action==='backup') return await store.backupTo(HAOS_BACKUP);
    if (action==='migrate') return await store.migrate(HAOS_BACKUP);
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
  const reason=error.message.startsWith('HAOS registration:') || error.message.startsWith('HAOS store:')
    ? error.message : 'Check input, command, permissions and database integrity.';
  console.error(error.code==='EEXIST' ? 'Destination already exists' : reason);
  process.exitCode=1;
}

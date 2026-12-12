import { openStore, restore } from './persistence/store.mjs';

// Paths stay in the local environment. Never dump SQLite error text or payloads.
const {HAOS_HOME,HAOS_BACKUP,HAOS_RESTORE,HAOS_SHA256}=process.env;
const action=process.argv[2];
try {
  if (action==='restore') {
    restore(HAOS_BACKUP,HAOS_RESTORE,HAOS_SHA256);
    console.log('Verified restore complete');
  } else {
    if (!['init','status','verify','backup'].includes(action)) throw Error();
    const store=openStore(HAOS_HOME,{create:action==='init'});
    try {
      if (action==='backup') console.log(await store.backupTo(HAOS_BACKUP));
      else {
        if (action==='verify') store.verify();
        console.log(JSON.stringify(store.status()));
      }
    } finally { store.close(); }
  }
} catch (error) {
  console.error(error.code==='EEXIST' ? 'Destination already exists' :
    'HAOS operation failed. Check command, private directory, permissions and database integrity.');
  process.exitCode=1;
}

import {slot} from './portable/template.mjs';
// Run from the repository root with a complete checkout. Only a separate,
// owner-private deployment may receive this output. No public student assets.

import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {committedSnapshot} from './committed.mjs';
import {inputs,signature,buildInputs} from './ui/live.mjs';
const out=resolve(process.argv[2]||'.');
if(out.startsWith(resolve('.')+sep)||out===resolve('.')||existsSync(out))throw Error('Use a new private directory outside the repo');
const {tree,data,checked,revision}=committedSnapshot();
const groups=inputs({tree,truncated:false});
const hashes=new Map(tree.map(t=>[t.path,t.sha]));
if(groups.size!==data.works.length||data.works.some(w=>w.issue||!groups.has(w.student+'/'+w.name)))
  throw Error('Incomplete or invalid baseline');
for(const f of data.materials)f.sha=hashes.get('students/'+f.path);
data.versions=Object.fromEntries([...groups].map(([id,g])=>[id,signature(g)]));
data.buildInputs=buildInputs(tree);
data.checked=checked;
data.revision=revision;
mkdirSync(out,{recursive:true});
const save=(file,text)=>writeFileSync(join(out,file),text,{mode:0o600});
const asset=name=>readFileSync(new URL(name,import.meta.url),'utf8');
save('baseline.json',JSON.stringify(data));
for(const file of ['live','online','aggregate','analytics','plans','identity','enumerated',
  'recovery','external','source','verdicts','folders']){
  save(file+'.mjs',asset('ui/'+file+'.mjs'));
}
save('runtime.mjs',asset('ui/network.mjs'));
let html=asset('ui/folders.html');
html=slot(html,'Локальные данные','Подключение…');
html=slot(html,'После публикации ревью откройте свежий снимок или обновите локальный дашборд.','Проверка обновлений выполняется автоматически каждые 90 секунд.');
html=slot(html,'<head>','<head><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex">');
save('index.html',html);

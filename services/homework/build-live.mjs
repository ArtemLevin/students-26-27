// Run from the repository root with a complete checkout. Only a separate,
// owner-private deployment may receive this output. No public student assets.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,join,sep} from 'node:path';
import {operations} from './operations.mjs';
import {inputs,signature} from './ui/live.mjs';
const out=resolve(process.argv[2]||'.');
if(out.startsWith(resolve('.')+sep)||out===resolve('.')||existsSync(out))throw Error('Use a new private directory outside the repo');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16000000}).trim();
const tree=git('ls-tree','-r','HEAD','students').split('\n').map(l=>{
  const [mode,type,sha,...path]=l.split(/\s/);
  return {type,sha,path:path.join(' ')};
});
const groups=inputs({tree,truncated:false});
const data=operations('students');
const hashes=new Map(tree.map(t=>[t.path,t.sha]));
if(groups.size!==data.works.length||data.works.some(w=>w.issue||!groups.has(w.student+'/'+w.name)))
  throw Error('Incomplete or invalid baseline');
for(const e of tree)if(e.path.includes('/homework/')&&e.path.endsWith('.json')&&
  (!existsSync(e.path)||git('hash-object',e.path)!==e.sha))throw Error('Check tracked homework files');
for(const f of data.materials)f.sha=hashes.get('students/'+f.path);
data.versions=Object.fromEntries([...groups].map(([id,g])=>[id,signature(g)]));
data.checked=Date.parse(git('log','-1','--format=%cI'));
data.revision=git('rev-parse','HEAD^{tree}');
mkdirSync(out,{recursive:true});
const save=(file,text)=>writeFileSync(join(out,file),text,{mode:0o600});
const asset=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const part=(file,start,end)=>{
  const src=asset(file),i=src.indexOf(start),j=src.indexOf(end,i);
  if(i<0||j<=i)throw Error('Source changed: '+file);
  return src.slice(i,j);
};
save('baseline.json',JSON.stringify(data));
for(const file of ['live','online','aggregate','analytics','plans'])save(file+'.mjs',asset('ui/'+file+'.mjs'));
save('source.mjs',part('materials.mjs','export function check','function lessonFromStem')+
  part('operations.mjs','export function sourceDate','function json'));
save('verdicts.mjs','const catalog='+asset('../../contracts/homework-analytics-v1/taxonomy.json')+';\n'+
  asset('../../shared/homework/taxonomy.mjs').split('const lookup =').map((s,i)=>i?'const lookup ='+s:'').join('')+
  part('folders.mjs','function check','function read(')+part('folders.mjs','const solutions','function inspect(')
  .replace('toDraft(sheet,pack);',"throw Error('Private worksheets are unsupported');"));
save('folders.mjs',"import {connect} from './online.mjs';\n"+
  asset('ui/folders.mjs').replace(/const token=.*\n.*history.replaceState.*\n/,'')
    .replace(/async function refresh\(\)[\s\S]*?onclick=refresh;/,'')
    .replace(/if\(globalThis.HAOS_SNAPSHOT\)[\s\S]*$/,"connect(receive,$('mode'),$('refresh')).catch(()=>{$('mode').textContent='Ошибка загрузки. Обновите страницу';});")
    .replace('clearSearch();\n  populate();','selectedWork=null;\n  populate();'));
save('index.html',asset('ui/folders.html')
  .replace('Локальные данные','Подключение…')
  .replace('После публикации ревью откройте свежий снимок или обновите локальный дашборд.','Проверка обновлений выполняется автоматически каждые 90 секунд.')
  .replace('<head>','<head><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex">'));

import {slot} from './template.mjs';
import {sourceControl} from '../ui/analytics.mjs';
import {appendFileSync} from 'node:fs';
import {unchanged} from './snapshot.mjs';
// Bundle the same live dashboard for file://. Read only the committed, public
// repository data. Never copy a teacher's database or untracked drafts.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {gzipSync} from 'node:zlib';
import {buildSync} from 'esbuild';
import {fileURLToPath} from 'node:url';
const here=fileURLToPath(new URL('.',import.meta.url));
process.chdir(resolve(here,'../../..'));
const run=(command,...args)=>execFileSync(command,args,{encoding:'utf8',maxBuffer:32*1024*1024});
const temp=mkdtempSync(join(tmpdir(),'haos-'));
const out=join(temp,'app');
const read=f=>readFileSync(join(out,f),'utf8');
try{
  run('git','diff','--quiet','HEAD','--','students');
  run(process.execPath,'services/homework/check-public.mjs');
  run(process.execPath,'services/homework/build-live.mjs',out);
  const data=JSON.parse(read('baseline.json'));
  const tracked=new Set(run('git','ls-tree','-r','--name-only','HEAD','students').split('\n'));
  for(const w of data.works){
    const base='students/'+w.student+'/site/data/';
    if(!tracked.has(base+'competency-catalog.json')||!tracked.has(base+'lessons/'+w.name+'.lesson.json'))
      for(const item of w.items)delete item.competency;
  }
  if(data.materials.some(f=>!tracked.has('students/'+f.path)))throw Error('Untracked material');
  for(const w of data.works){
    if(!tracked.has('students/'+w.student+'/student-contract.json'))w.display=w.student;

  }
  const bytes=gzipSync(JSON.stringify(data),{level:9}).toString('base64');
  writeFileSync(join(out,'runtime.mjs'),'export {start,statement} from '+JSON.stringify(join(here,'adapter.mjs'))+';');
  const result=buildSync({entryPoints:[join(out,'folders.mjs')],bundle:true,format:'iife',
    target:'es2022',minify:true,write:false,charset:'utf8'});
  // Keep the payload out of esbuild's character frequency analysis. Otherwise
  // a timestamp alone can change every minified identifier in the application.
  const js=slot(result.outputFiles[0].text,'HAOS_BUNDLE_PAYLOAD',bytes).replace(/<\/script/gi,'<\\/script');
  const license=readFileSync(join(here,'node_modules/katex/LICENSE'),'utf8');
  let html=slot(read('index.html'),'<head>',"<head><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src https://api.github.com; base-uri 'none'; form-action 'none'\">");
  html=slot(html,'</style>',readFileSync(join(here,'math.css'),'utf8')+'</style>');
  html=slot(html,'Подключение…','Открываю данные…');
  html=slot(html,'<script type="module" src="folders.mjs"></script>','<\x21-- KaTeX\n'+license+'-->\n<script>'+js+'</script>');
  const previous=run('git','ls-files','--','homework.html')?readFileSync('homework.html','utf8'):'';
  if(!unchanged(previous,html))writeFileSync('homework.html',html);
  // Only aggregated counts go to public Actions logs.
  const {checklist,review,problems}=sourceControl(data.materials);
  const stats=c=>c.registered+'/'+c.total+' (вручную '+c.manual+')';
  const report='HAOS-37 · чек-листы '+stats(checklist)+' · ревью '+stats(review)+' · проверить файлов '+problems;
  console.log(report);
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,report+'\n\n');
}finally{rmSync(temp,{recursive:true,force:true});}

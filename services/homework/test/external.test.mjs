import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {marker,describe,parseMarker} from '../materials.mjs';
import {ingest} from '../ingest.mjs';
import {preflight} from '../preflight.mjs';
import {operations,sourceDate} from '../operations.mjs';
import {externalName,externalPath,externalWork} from '../ui/external.mjs';
import {update} from '../ui/live.mjs';
import {match} from '../folders.mjs';
import {project,summary,solutionQuality,concerns,reviewAudit} from '../ui/analytics.mjs';

const task=(number,correct)=>({number,part:0,status:correct?'CORRECT':'INCORRECT',
  solutionVerdict:correct?'correct':'incorrect',answerVerdict:correct?'correct':'incorrect'});
const input={format:'haos-external-1',student:'demo',source:'exam',ref:'29',date:'2026-12-14',
  subject:'math',attempt:1,rows:[task(2,true),task(17,false),{number:25,part:0,status:'UNREADABLE'}]};
const retry={...input,attempt:2,rows:[{number:2,part:0,status:'UNKNOWN'},task(17,true),task(25,false)]};
const file='students/demo/review_docs/14.12.26.tex',again=file.replace('.tex','-attempt-2.tex');
const bytes=i=>Buffer.from('\\begin{document}\nReview\n\\end{document}\n'+marker({format:'haos-material-3',type:'external',input:i}));
function fixture(){
  const files=new Map();
  const store={read:p=>files.get(p),create:(p,v)=>files.set(p,v),list:()=>[]};
  const run=(i,path=file)=>ingest([path],()=>bytes(i),store);
  return {files,store,run};
}

test('external import validates owner, fields, retry identity, duplicates and gaps',()=>{
  const {files,store,run}=fixture();
  assert.equal(preflight('demo',file,bytes(input),store,{input}).status,'ready');
  assert.equal(files.size,0);
  assert.equal(run(retry,again).queue.length,1);
  assert.deepEqual(run(input).created,[externalPath(input)]);
  assert.deepEqual(run(input).unchanged,[externalPath(input)]);
  assert.equal(run({...input,rows:[task(2,true)]}).queue[0].reason,'version-conflict');
  assert.equal(run({...retry,rows:retry.rows.toReversed()},again).queue.length,1);
  assert.deepEqual(run(retry,again).created,[externalPath(retry)]);
  assert.equal(files.size,2);
  assert.equal(preflight('demo',again,bytes(retry),store,{input:retry}).status,'unchanged');
  for(const patch of [{student:'other'},{ref:'../private'},{source:'auto'},{date:'2026-02-31'},
      {teacherKey:'secret'},{rows:[{...task(1,true),statement:'private'}]},{rows:[]},
      {rows:[task(1,true),task(1,true)]},{rows:[task(1,true),{...task(1,true),part:2}]},
      {rows:[{number:1,part:0,status:'UNKNOWN'}]},{rows:[{...task(2,true),solutionVerdict:'incorrect'}]}]){
    assert.equal(fixture().run({...input,...patch}).created.length,0);
  }
  assert.equal(fixture().run(input,'students/demo/tex_docs/14.12.26.tex').created.length,0);
});

test('one external work contributes to assessed quality only and preserves retry history',()=>{
  const work=externalWork('demo',externalName(input),{'external-input':input,'attempts/2':retry});
  const assigned={student:'demo',name:'2026-12-13',items:[{status:'INCORRECT',solution:'incorrect'}]};
  const first=project([assigned,work]),last=project([assigned,work],true);
  assert.deepEqual(summary(first),summary([assigned]));
  assert.deepEqual(reviewAudit(first),reviewAudit([assigned]));
  assert.equal(concerns(first).length,1);
  assert.deepEqual(solutionQuality(first),{assessed:3,correct:1,partial:0,incorrect:2});
  assert.deepEqual(solutionQuality(last),{assessed:4,correct:2,partial:0,incorrect:2});
});

test('live view, local snapshot, direct JSON and public guard agree',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'haos-ext-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const save=(path,text)=>{mkdirSync(dirname(join(dir,path)),{recursive:true});writeFileSync(join(dir,path),text);};
  const docs=new Map([[externalPath(input),JSON.stringify(input)],[externalPath(retry),JSON.stringify(retry)],[file,bytes(input).toString()]]);
  for(const [path,text] of docs)save(path,text);
  const local=operations(join(dir,'students'));
  assert.equal(local.works[0].external,true);
  assert.equal(local.materials[0].state,'linked');
  const tree={truncated:false,tree:[...docs.keys()].map(path=>({path,type:'blob',sha:path}))};
  const live=await update({works:[],materials:[],versions:{}},match,k=>docs.get(k),tree,
    {sourceDate,parseMarker,describe,now:Date.parse('2026-12-15')});
  assert.equal(live.materials[0].state,'linked');
  assert.deepEqual(live.works,local.works);
  assert.equal(summary(live.works).works,0);
  const git=(...args)=>execFileSync('git',args,{cwd:dir,stdio:'pipe'});
  git('init','-q');git('add','students');
  const check=()=>execFileSync(process.execPath,[fileURLToPath(new URL('../check-public.mjs',import.meta.url))],{cwd:dir,stdio:'pipe'});
  assert.match(check().toString(),/external: 1/);
  save(externalPath(retry),JSON.stringify({...retry,student:'different'}));
  assert.throws(check);
});
test('external review dates agree with the first file and later retries',()=>{
  const {run}=fixture();
  assert.ok(run({...input,date:'2026-12-13'}).queue.length);
  assert.ok(run(input).created.length);
  assert.ok(run(retry,again.replace('14.12','13.12')).queue.length);
  assert.ok(run(retry,again.replace('14.12','15.12')).created.length);
});
test('direct external input rejects future registration',()=>{
  const future={...input,date:'2099-12-14'};
  assert.throws(()=>externalWork('demo',externalName(future),{'external-input':future}));
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {update} from '../ui/live.mjs';
import {match} from '../folders.mjs';
import {sourceDate} from '../operations.mjs';
import {describe,parseMarker,marker} from '../materials.mjs';
import {summary,project} from '../ui/analytics.mjs';
const task={stream:'exercise',number:1,part:0,statement:'2+3'};
const checklist={plan:{mode:'A',subject:'math',days:[{exercises:1,formulas:0,parts:[]}]},blocks:[{tasks:[task]}]};
const sheet=correct=>({format:'haos-unbound-1',rows:[{...task,status:correct?'CORRECT':'INCORRECT',
  solutionVerdict:correct?'correct':'incorrect',answerVerdict:correct?'correct':'incorrect'}]});
const files={'checklist-input':checklist,'review-input':sheet(false),'attempts/2':sheet(true)};
const root='students/demo/homework/2026-12-13/';
const tree=n=>({truncated:false,tree:Object.keys(files).slice(0,n).map(sha=>({sha,path:root+sha+'.json',type:'blob'}))});
const read=async key=>JSON.stringify(files[key]);
const start={works:[],versions:{},materials:[]};
test('live snapshots advance from assigned to reviewed to retry without double counting',async()=>{
  const a=await update(start,match,read,tree(1));
  assert.equal(summary(a.works).reviewed,0);
  const b=await update(a,match,read,tree(2));
  assert.equal(summary(b.works).incorrect,1);
  const c=await update(b,match,read,tree(3));
  assert.equal(summary(project(c.works,true)).correct,1);
  assert.equal(summary(project(c.works)).incorrect,1);
  assert.equal(summary(project(c.works)).n,1);
  const fail=()=>{throw Error('offline');};
  assert.deepEqual(await update(c,match,fail,tree(3)),c);
  await assert.rejects(update(b,match,fail,tree(3)));
  await assert.rejects(update(b,match,read,{...tree(2),truncated:true}));
  assert.equal(summary(b.works).incorrect,1);
});
test('source gets linked only when the corresponding JSON arrives',async()=>{
  const src='\\end{document}\n'+marker({format:'haos-material-2',type:'review',assignmentId:'demo/2026-12-13',input:sheet(false)});
  const load=(old,n)=>update(old,match,key=>key==='tex'?src:read(key),
    {truncated:false,tree:[...tree(n).tree,{path:'students/demo/review_docs/16.12.26.tex',type:'blob',sha:'tex'}]},
    {describe,parseMarker,sourceDate,now:Date.parse('2026-12-16')});
  const first=await load(start,1);
  assert.equal(first.materials[0].state,'pending');
  assert.equal((await load(first,2)).materials[0].state,'linked');
});
test('mismatched assignment is never scored',async()=>{
  const d=await update(start,match,key=>key==='review-input'?JSON.stringify(sheet(true)).replace('2+3','3+2'):read(key),tree(2));
  assert.ok(d.works[0].issue);
  assert.equal(summary(d.works).assessed,0);
});
test('a review leaves an unchanged legacy checklist verified and excludes future documents',async()=>{
  const first=await update(start,match,read,tree(1));
  first.materials=[{student:'demo',path:'demo/tex_docs/13.12.26.tex',sha:'tex',kind:'checklist',state:'linked',lesson:'2026-12-13'}];
  const next=tree(2);
  for(const date of ['13.12.26','21.08.36'])next.tree.push({path:'students/demo/tex_docs/'+date+'.tex',type:'blob',sha:'tex'});
  const data=await update(first,match,read,next,{describe,parseMarker,sourceDate,now:Date.parse('2026-12-16')});
  assert.deepEqual(data.materials,first.materials);
  assert.equal(summary(data.works).reviewed,1);
});

test('bad JSON affects one work, preserves the last good result and recovers',async()=>{
  const orig=await update(start,match,read,tree(2));
  const next=tree(2);
  next.tree[1].sha='broken';
  next.tree.push(...tree(2).tree.map(e=>({...e,path:e.path.replace('demo','other')})));
  const bad=await update(orig,match,key=>key==='broken'?'{':read(key),next);
  assert.equal(summary(bad.works).incorrect,1);
  assert.equal(summary(bad.works).issues,1);
  assert.equal(bad.works[0].previousResult.items[0].solution,'incorrect');
  const fixed=await update(bad,match,read,tree(2));
  assert.equal(summary(fixed.works).issues,0);
  assert.equal(summary(fixed.works).incorrect,1);
});
test('bad new retry preserves first attempt and previously validated retries',async()=>{
  const valid=await update(start,match,read,tree(3));
  const broken=tree(3);
  broken.tree[2].sha='bad';
  const corrupt=key=>key==='bad'?'{"format":"haos-unbound-1","rows":[]}':read(key);
  const cold=await update(start,match,corrupt,broken);
  assert.equal(summary(cold.works).incorrect,1);
  assert.match(cold.works[0].issue,/№ 2/);
  const warm=await update(valid,match,corrupt,broken);
  assert.equal(summary(project(warm.works,true)).correct,0);
  assert.equal(summary(warm.works).incorrect,1);
});
test('auto is re-evaluated when a second identical checklist arrives or disappears',async()=>{
  const src='\\end{document}\n'+marker({format:'haos-material-2',type:'review',assignmentId:'demo/auto',subject:'math',attempt:1,input:sheet(false)});
  const load=(old,extra)=>update(old,match,key=>key==='tex'?src:read(key),
    {truncated:false,tree:[...tree(2).tree,...extra,{path:'students/demo/review_docs/16.12.26.tex',type:'blob',sha:'tex'}]},
    {describe,parseMarker,sourceDate,now:Date.parse('2026-12-16')});
  const first=await load(start,[]);
  assert.equal(first.materials[0].state,'linked');
  assert.equal(first.materials[0].lesson,'2026-12-13');
  const more=await load(first,[{...tree(1).tree[0],path:root.replace('13','14')+'checklist-input.json'}]);
  assert.equal(more.materials[0].state,'ambiguous-checklist');
  assert.equal((await load(more,[])).materials[0].state,'linked');
});

test('unmarked sources show candidates only and reconsider later registrations',async()=>{
  const text=String.raw`\begin{document}
\task{1}{Пример}
\block{Текст задания}
Найдите сумму пяти и двух.
\block{Ваше решение}
Текст ответа
\end{document}`;
  const src={type:'blob',path:'students/demo/review_docs/16.12.26.tex',sha:'tex'};
  const load=(old,keys)=>update(old,match,key=>key==='tex'?text:
    JSON.stringify(checklist).replace('2+3','Найдите сумму пяти и двух.'),
    {truncated:false,tree:[src,...keys.map(day=>({type:'blob',sha:day,
      path:root.replace('13',day)+'checklist-input.json'}))]},
    {describe,parseMarker,sourceDate,now:Date.parse('2026-12-16')});
  const first=await load(start,['13']);
  assert.equal(first.materials[0].matches,1);
  assert.equal(first.materials[0].state,'unbound');
  const second=await load(first,['13','14']);
  assert.equal(second.materials[0].matches,2);
  assert.equal(summary(second.works).reviewed,0);
});
test('manual links are derived from current locators, including removal and restoration',async()=>{
  const path='students/demo/review_docs/16.12.26.tex';
  const load=(old,linked)=>update(old,match,key=>{
    if(key==='source')return 'unmarked';
    if(key==='linked'){
      const r=sheet(true);r.rows[0].locator='review_docs/16.12.26.tex · exercise № 1';
      return JSON.stringify(r);
    }
    return read(key);
  },{truncated:false,tree:[...tree(2).tree.map((e,i)=>i&&linked?{...e,sha:'linked'}:e),
    {type:'blob',path,sha:'source'}]}, {describe,parseMarker,sourceDate,now:Date.parse('2026-12-16')});
  const first=await load(start,true);
  assert.equal(first.materials[0].state,'manual');
  const removed=await load(first,false);
  assert.equal(removed.materials[0].state,'unbound');
  assert.equal((await load(removed,true)).materials[0].state,'manual');
});
test('all unknown public review cannot become a linked source',async()=>{
  const empty={format:'haos-unbound-1',rows:[{...task,status:'UNKNOWN'}]};
  const bad=await update(start,match,k=>k==='review-input'?JSON.stringify(empty):read(k),tree(2));
  assert.ok(bad.works[0].issue);
  assert.equal(summary(bad.works).reviewed,0);
});
test('overview and source quality count the same verified prefix after a broken retry',async()=>{
  const {solutionQuality}=await import('../ui/analytics.mjs');
  const previous=await update(start,match,read,tree(3));
  for(const n of [1,2]){
    const next=tree(3);
    next.tree[n].sha='bad';
    const result=await update(previous,match,k=>k==='bad'?'{':read(k),next);
    for(const last of [false,true]){
      const list=project(result.works,last);
      assert.equal(summary(list).assessed,n-1);
      assert.equal(solutionQuality(list).assessed,n-1);
      assert.equal(summary(list).correct,0);
    }
  }
});
test('build metadata tracks names, competency files and UI, ignoring bot output',async()=>{
  const {buildInputs}=await import('../ui/live.mjs');
  const extra=['students/demo/student-contract.json','students/demo/site/data/lessons/2026-12-13.lesson.json',
    'students/demo/site/data/competency-catalog.json','services/homework/ui/folders.mjs','homework.html']
    .map((path,i)=>({path,sha:String(i),type:'blob'}));
  const first=await update(start,match,read,tree(1));
  const next=await update(first,match,read,{...tree(1),tree:[...tree(1).tree,...extra]});
  assert.equal(next.buildInputs.length,4);
  assert.deepEqual(next.buildInputs,buildInputs(extra.slice(0,4).reverse()));
  assert.notDeepEqual(next.buildInputs,first.buildInputs);
});
test('explicit public deadlines reach the online reader and malformed dates fail',async()=>{
  const dueAt='2026-12-18T18:00:00+03:00';
  const load=value=>update(start,match,()=>JSON.stringify({...checklist,blocks:[{tasks:[task],dueAt:value}]}),tree(1));
  assert.equal((await load(dueAt)).works[0].items[0].dueAt,dueAt);
  assert.ok((await load('2026-02-31T12:00:00Z')).works[0].issue);
});

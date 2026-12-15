import test from 'node:test';
import assert from 'node:assert/strict';
import {project,summary,grouped,repeated,activity,activityGroups,competencyGroups} from '../ui/analytics.mjs';
import {folderSnapshot} from '../dashboard.mjs';
const work={name:'2026-10-10',subject:'math',student:'one',review:true,items:[
  {status:'CORRECT_ANSWER_WRONG_REASONING',answer:'correct',solution:'partial'},
  {status:'UNKNOWN'},{status:'NOT_PRESENTED'},{status:'UNREADABLE'}
]};
test('coverage, answers, presented work and reasoned solutions use independent denominators',()=>{
  const a=summary(project([work]));
  assert.deepEqual([a.n,a.known,a.presented,a.assessed,a.answer,a.correct,a.complete],[4,3,2,1,1,0,0]);
  assert.equal(a.overdue,0);
  assert.equal(summary([]).n,0);
});
test('a later unknown does not erase the last observed outcome',()=>{
  const results=[{status:'CORRECT',solution:'correct',answer:'correct'},...work.items.slice(1)];
  const w={...work,history:[results,results.map(()=>({status:'UNKNOWN'}))]};
  const a=summary(project([w])),b=summary(project([w],true));
  assert.deepEqual([a.n,b.n,a.correct,b.correct,a.improved,b.improved],[4,4,0,1,1,1]);
});
test('follow up requires explicit absence, obligation and past deadline and is cleared by a submission',()=>{
  const item={status:'NOT_PRESENTED',required:true,dueAt:'2026-09-10T18:00:00+03:00'};
  const w={...work,items:[item,{...item,required:false},{...item,status:'UNKNOWN'},{...item,dueAt:null}]};
  const now=Date.parse('2026-09-10T15:00:01Z');
  assert.equal(summary(project([w],false,now-2000)).overdue,0);
  assert.equal(summary(project([w],false,now)).overdue,1);
  assert.equal(summary(project([{...w,issue:'broken'}],false,now)).overdue,0);
  w.history=[[{status:'UNREADABLE'},...w.items.slice(1)]];
  assert.equal(summary(project([w],false,now)).overdue,0);
});
test('repetition needs separate lessons within one subject and one student',()=>{
  const i={...work.items[0],cause:'ALG-SIGN'};
  const a={...work,items:[i,i]},b={...a,name:'2026-11-10'};
  assert.deepEqual(repeated(project([a,{...b,student:'two'},{...b,subject:'physics'}])),[]);
  const rows=project([a,b]);
  assert.equal(grouped(rows,w=>w.date.slice(0,7)).length,2);
  assert.equal(repeated(rows)[0].lessons.size,2);
});
test('snapshot encodes hostile HTML as data and contains no external scripts',()=>{
  const html=folderSnapshot([{...work,student:'</script><img src=x>'}],'13.12.2026');
  assert.ok(!html.includes('<img src=x>'));
  assert.ok(!html.includes('src="folders.mjs"'));
  assert.equal(html.split('</script>').length,2);
  new Function(html.split('<script>')[1].split('</script>')[0]);
});
test('skills count prompt coverage separately from evidence and respect retries',()=>{
  const item={stream:'exercise',statement:'Раскройте скобки и упростите: 2(x+1)'};
  const source=[{...work,items:work.items.map(i=>({...item,...i})),
    history:[[{status:'CORRECT',solution:'correct'},...work.items.slice(1)]]}];
  const {labeled,total,groups}=activityGroups(project(source));
  assert.deepEqual([labeled,total,groups.length],[4,4,1]);
  const [g]=groups;
  assert.equal(g.skill,'Раскрывать скобки');
  assert.deepEqual([g.assessed,g.partial,g.incorrect,g.lessons.size],[1,1,0,1]);
  assert.equal(activityGroups(project(source,true)).groups[0].partial,0);
  assert.equal(activity('physics',item),null);
  assert.equal(activity('math',{...item,stream:'formula'}),null);
  assert.equal(activity('math',{...item,statement:'x+1'}),null);
  assert.equal(activity('math',{...item,statement:'Найдите вероятность события.'}).topic,'Вероятность');
});

test('catalog codes are scoped by learner, retries never double-count a task',()=>{
  const competency={id:'shared',title:'Тема'};
  const a={...work,items:work.items.map(i=>({...i,competency})),
    history:[[{status:'CORRECT',solution:'correct'},...work.items.slice(1)]]};
  const groups=competencyGroups(project([a,{...a,student:'other'}],true));
  assert.equal(groups.length,2);
  for(const g of groups)assert.deepEqual([g.assessed,g.n,g.correct,g.lessons.size],[1,4,1,1]);
});
test('recognise math tasks without classifying unrelated formulas',()=>{
  const topic=statement=>activity('math',{stream:'exercise',statement})?.topic;
  assert.equal(topic(String.raw`$\sqrt{x+5}=4$`),'Уравнения');
  assert.equal(topic(String.raw`$3x\le 1$`),'Неравенства');
  assert.equal(topic('Вычислите: 2+3*4'),'Вычисления');
  assert.equal(topic('Площадь полной поверхности куба равна 96. Найдите ребро.'),undefined);
  assert.equal(topic('y=3x+1'),undefined);
});

test('review audit is exclusive and unknown evidence can be supplied on retry',async()=>{
  const {reviewAudit}=await import('../ui/analytics.mjs');
  const unknown={status:'UNKNOWN'},absent={status:'NOT_PRESENTED'},correct={status:'CORRECT',solution:'correct'};
  const data=[{...work,issue:'broken'},{...work,review:false,items:[unknown]},
    {...work,items:[unknown]},{...work,items:[absent,unknown],history:[[unknown,correct]]},
    {...work,items:[absent,{status:'UNREADABLE'}]}];
  const initial={issue:1,noReview:1,partialReview:1,emptyReview:1,fullReview:1,gaps:2};
  assert.deepEqual(reviewAudit(project(data)),initial);
  assert.deepEqual(reviewAudit(project(data,true)),{...initial,partialReview:0,fullReview:2,gaps:1});
});

import {recentChange,workQueue} from '../ui/analytics.mjs';
test('comparison uses complete distinct current dates with one subject and selected retry',()=>{
  const example=(name,solution)=>({...work,name,items:[{status:solution==='correct'?'CORRECT':'INCORRECT',solution}]});
  const first=example('2026-12-13','incorrect');
  const second=example('2026-12-14','correct');
  const retry={...first,history:[[{status:'CORRECT',solution:'correct'}]]};
  assert.equal(recentChange(project([retry,second])).delta,100);
  assert.equal(recentChange(project([retry,second],true)).delta,0);
  assert.equal(recentChange(project([first,second,example('2026-12-14-extra','incorrect')])).delta,50);
  assert.equal(recentChange(project([second,example('2026-12-15','incorrect')])).delta,-100);
  for(const item of [{...first,review:false},{...first,issue:'invalid'},{...first,subject:'physics'},
    {...first,external:true},{...first,name:'2026-12-12'},{...first,items:[...first.items,{status:'UNKNOWN'}]}]){
    assert.equal(recentChange(project([item,second])),null);
  }
  assert.equal(recentChange([]),null);
});
test('local notes prioritize actual receipts without changing missing data',()=>{
  const rows=project(['a','b','c'].map(student=>({...work,student,review:false,items:[{status:'UNKNOWN'}]})));
  const before=summary(rows);
  const tasks=workQueue(rows,w=>({a:'absent',c:'received'})[w.student]);
  assert.deepEqual(tasks.map(t=>t.action),['grade','confirm','follow']);
  assert.deepEqual(summary(rows),before);
});

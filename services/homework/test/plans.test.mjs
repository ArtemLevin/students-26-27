import test from 'node:test';
import assert from 'node:assert/strict';
import {project} from '../ui/analytics.mjs';
import {nextLesson,lessonAction} from '../ui/plans.mjs';

const wrong={status:'INCORRECT',solution:'incorrect'};
const right={status:'CORRECT',solution:'correct'};
const partial={status:'CORRECT_ANSWER_WRONG_REASONING',solution:'partial',answer:'correct'};
const item={stream:'exercise',statement:'Решите уравнение 2x=12',...wrong};
function work(day,verdict=wrong,retries=[]){
  return {student:'a',subject:'math',name:'2026-10-'+day,items:[{...item,...verdict}],history:retries.map(r=>[r])};
}
const plan=(...rows)=>nextLesson(project(rows));

test('same-day duplicates, other learners and other subjects never reinforce a skill',()=>{
  const a=work(10);
  const rows=plan({...a,items:[item,item]},{...a,name:a.name+'-extra'},
    {...work(11),student:'b'},{...work(11),subject:'physics'});
  assert.deepEqual(rows.map(g=>g.kind),['single','single','inspect']);
  assert.equal(rows.find(g=>g.student==='a'&&g.skill).items.size,3);
});
test('repetition uses exact supporting items and dates, including partial solutions',()=>{
  const rows=project([work(12,partial),work(10),work(11,right),work(13)]);
  const [g]=nextLesson(rows);
  assert.equal(g.kind,'repeat');
  assert.equal(g.difficultyDates,2);
  assert.deepEqual([...g.items],[rows[0].items[0],rows[3].items[0]]);
  assert.equal(g.partial,1);
  assert.match(lessonAction(g),/верный ответ/);
});
test('later success is a follow-up check, not a resubmission or permanent mastery',()=>{
  assert.equal(plan(work(13,right),work(10),work(11))[0].kind,'check');
  assert.equal(plan(work(10),work(11,right),work(12))[0].kind,'single');
  assert.deepEqual(plan(work(11,right)),[]);
});
test('only an assessed correction of the same item counts, regardless of attempt selector',()=>{
  const w=work(10,wrong,[partial,right,{status:'UNKNOWN'}]);
  for(const last of [true,false]){
    const [g]=nextLesson(project([w],last));
    assert.equal(g.kind,'fixed');
    assert.equal(g.items.size,1);
  }
  assert.equal(plan(work(11,wrong,[right,wrong]))[0].kind,'single');
  assert.equal(plan(work(12,wrong,[{status:'NOT_PRESENTED'}]))[0].kind,'single');
});
test('missing grades, file issues and topic guesses cannot trigger recommendations',()=>{
  const a=work(10);
  assert.deepEqual(plan({...a,issue:'invalid'},{...a,items:['UNREADABLE','NOT_PRESENTED','UNKNOWN'].map(status=>
    ({stream:'exercise',statement:item.statement,status,competency:{id:'shared'}}))}),[]);
  const unclassified={...a,items:[{...item,statement:'x'}]};
  assert.deepEqual(plan(unclassified,{...unclassified,name:'2026-10-11'}).map(g=>g.kind),['inspect','inspect']);
});

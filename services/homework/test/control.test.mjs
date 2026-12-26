import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceControl,operationalDay,inputIdentity,evidenceLabel} from '../ui/analytics.mjs';

const now=Date.parse('2026-12-13T21:00Z');
const source=(path,extra={})=>({student:'u',path,date:'2026-12-14',lesson:'2026-12-13',kind:'review',state:'linked',...extra});
test('control window uses the Moscow day and excludes future and archive sources',()=>{
  assert.equal(operationalDay('2026-12-14',now-1),false);
  assert.equal(operationalDay('2026-12-14',now),true);
  assert.equal(operationalDay('2026-12-13',now),true);
  const a=sourceControl([source('a',{date:'2026-12-12'}),source('b',{date:'2036-08-21'})],now);
  assert.equal(a.rows.length,0);
  assert.equal(a.review.total,0);
});
test('distinct sources, manual links and actual retries have separate meanings',()=>{
  const files=[source('a'),source('a'),source('b',{attempt:2}),source('c',{kind:'checklist'}),
    source('d',{student:'v'}),source('e',{state:'manual',lesson:'2026-10-10'}),
    source('f',{state:'ambiguous-checklist',lesson:undefined})];
  const a=sourceControl(files,now);
  assert.equal(a.problems,1);
  assert.deepEqual(a.review,{total:5,registered:4,linked:3,manual:1});
  assert.equal(a.checklist.registered,1);
  const b=sourceControl([...files,source('g',{state:'conflict'})],now);
  assert.equal(b.problems,3);
  assert.deepEqual(b.rows.filter(x=>x.duplicate).map(x=>x.file.path),['a','g']);
});
test('missing review, received, explicitly absent, partial, erroneous and technical states',()=>{
  const work={items:[{status:'UNKNOWN'}]};
  assert.match(evidenceLabel(work),/сведений о сдаче нет/);
  assert.match(evidenceLabel(work,'received'),/ожидает/);
  assert.match(evidenceLabel(work,'absent'),/подтверждено/);
  work.review=true;
  assert.match(evidenceLabel(work,'absent'),/Нет проверенных/);
  work.items.push({status:'INCORRECT',solution:'incorrect'});
  assert.match(evidenceLabel(work),/частично · есть ошибки/);
  work.items.shift();
  assert.match(evidenceLabel(work),/полностью · есть ошибки/);
  work.issue='invalid';
  assert.match(evidenceLabel(work),/Ошибка регистрации/);
});
test('only changes to registered inputs or source blobs affect freshness',()=>{
  const snap={versions:{x:'A',y:'B'},materials:[source('a',{sha:'1'}),source('b',{sha:'2'})]};
  const key=inputIdentity(snap);
  assert.equal(key,inputIdentity({...snap,versions:{y:'B',x:'A'},revision:'another',materials:snap.materials.toReversed()}));
  assert.notEqual(key,inputIdentity({...snap,versions:{x:'C',y:'B'}}));
  assert.notEqual(key,inputIdentity({...snap,materials:[]}));
});

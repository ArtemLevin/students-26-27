import test from 'node:test';
import assert from 'node:assert/strict';
import {slot} from '../portable/template.mjs';
import {match} from '../ui/verdicts.mjs';

test('require one unambiguous slot and insert JS and math literally',()=>{
  assert.equal(slot('a<>b','<>',"$&$$"),'a$&$$b');
  for(const s of ['ab','a<><>b'])assert.throws(()=>slot(s,'<>',''));
});

test('browser cannot accept a bound private worksheet without the local validator',()=>{
  const input={plan:{studentKey:'s',checklistId:'c'},teacherKey:'t'};
  const row={itemId:'id',status:'NOT_PRESENTED'};
  assert.throws(()=>match(input,{},[{itemId:'id'}],{format:'haos-review-1',rows:[row]}));
});

test('browser grading commits no partial results after a coordinate conflict',()=>{
  const item={stream:'A',number:1,part:1,statement:'x'};
  const row={...item,status:'NOT_PRESENTED'};
  const sheet={format:'haos-unbound-1',rows:[row,row]};
  assert.throws(()=>match({},null,[item],sheet));
  assert.equal(item.status,undefined);
  sheet.rows.pop();
  match({},null,[item],sheet);
  assert.equal(item.status,row.status);
});

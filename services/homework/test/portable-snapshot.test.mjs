import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {unchanged} from '../portable/snapshot.mjs';

function page(extra={},app='ui'){
  const data={works:[{items:[]}],materials:[],revision:'a'.repeat(40),checked:1,...extra};
  return app+' atob("'+gzipSync(JSON.stringify(data)).toString('base64')+'")';
}
test('portable refresh skips only metadata changes',()=>{
  assert.equal(unchanged(page(),page({revision:'b'.repeat(40),checked:5})),true);
  for(const next of [page({works:[{},{}]}),page({works:[{items:[{status:'CORRECT'}]}]}),
    page({materials:['pending']}),page({versions:{attempt:2}}),page({},'ui2')])
    assert.equal(unchanged(page(),next),false);
  assert.equal(unchanged('broken',page()),false);
  assert.throws(()=>unchanged(page(),'broken'));
  assert.throws(()=>unchanged(page(),page({works:[]})));
});

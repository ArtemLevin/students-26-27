import test from 'node:test';
import assert from 'node:assert/strict';
import {HEAVY_JOBS,evaluateMergeGate} from './merge-gate.mjs';

const fixture = (heavy='true', result='success') => ({
  scope:{result:'success', outputs:{heavy,migration_recovery:'false',mode:'full'}},
  cabinet:{result:'skipped'},
  ...Object.fromEntries(HEAVY_JOBS.map(id=>[id,{result}]))
});
test('heavy requires every expected job to succeed',()=>{
  assert.equal(evaluateMergeGate(fixture()).ok,true);
  for (const id of HEAVY_JOBS) for (const result of ['skipped','failure','cancelled','unknown',undefined]) {
    const needs=fixture(); needs[id]={result};
    assert.equal(evaluateMergeGate(needs).ok,false,id+': '+result);
  }
});
test('light accepts intentional skips but not failures or missing jobs',()=>{
  assert.equal(evaluateMergeGate(fixture('false','skipped')).ok,true);
  assert.equal(evaluateMergeGate(fixture('false','success')).ok,true);
  for (const id of HEAVY_JOBS) {
    for (const result of ['failure','cancelled','unknown']) {
      const needs=fixture('false','skipped'); needs[id]={result};
      assert.equal(evaluateMergeGate(needs).ok,false);
    }
    const needs=fixture('false','skipped'); delete needs[id];
    assert.equal(evaluateMergeGate(needs).ok,false);
  }
});
test('scope must pass and emit valid outputs; migration cannot be light',()=>{
  for (const result of ['failure','cancelled','skipped',undefined]) {
    const needs=fixture(); needs.scope.result=result;
    assert.equal(evaluateMergeGate(needs).ok,false);
  }
  for (const key of ['heavy','migration_recovery','mode']) {
    const needs=fixture(); delete needs.scope.outputs[key];
    assert.equal(evaluateMergeGate(needs).ok,false);
  }
  const needs=fixture('false','skipped'); needs.scope.outputs.migration_recovery='true';
  assert.equal(evaluateMergeGate(needs).ok,false);
  const valid=fixture(); valid.scope.outputs.migration_recovery='true';
  assert.equal(evaluateMergeGate(valid).ok,true);
  assert.equal(evaluateMergeGate(null).ok,false);
});

test('a scoped publication requires a successful cabinet job and explicit skips for global jobs',()=>{
  const needs=fixture('true','skipped');
  needs.scope.outputs.mode='cabinet';
  needs.scope.outputs.student='nikol_sarkisyants';
  needs.cabinet.result='success';
  assert.equal(evaluateMergeGate(needs).ok,true);
  for (const result of ['skipped','failure','cancelled',undefined]) {
    assert.equal(evaluateMergeGate({...needs,cabinet:{result}}).ok,false);
  }
  assert.equal(evaluateMergeGate({...needs,dashboard:{result:'success'}}).ok,false);
  delete needs.scope.outputs.student;
  assert.equal(evaluateMergeGate(needs).ok,false);
});

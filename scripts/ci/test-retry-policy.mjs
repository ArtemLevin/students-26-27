import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyRetry} from './retry-policy.mjs';
const log='##[error]Failed to CreateArtifact: Failed to make request after 5 attempts: Request timeout: /twirp/github.actions.results.api.v1.ArtifactService/CreateArtifact';
const step={name:'Run actions/upload-artifact@v4',log};
const input={conclusion:'failure',attempt:1,failedSteps:[step]};
test('exact observed artifact timeout is eligible within bounded budget',()=>{
  assert.deepEqual(classifyRetry(input),{retry:true,reason:'artifact-service-timeout',delaySeconds:30});
  assert.equal(classifyRetry({...input,attempt:2}).delaySeconds,60);
  for(const attempt of [0,3,4,undefined,NaN])assert.equal(classifyRetry({...input,attempt}).retry,false);
});
test('functional and mixed failures are never retried automatically',()=>{
  for(const failedSteps of [
    [{name:'Run regression suite',log}],
    [{...step,log:log+'\nAssertionError: expected 1'}],
    [step,{name:'Run regression suite',log:'not ok 1 - wrong answer'}],
    [{...step,log:'No files were found'}],
    [{...step,log:'Request timeout: unknown endpoint'}],
    [{name:step.name}],[],undefined
  ])assert.equal(classifyRetry({...input,failedSteps}).retry,false);
});
test('cancelled, successful, skipped and unknown runs do not qualify',()=>{
  for(const conclusion of ['cancelled','success','skipped','timed_out',undefined])
    assert.equal(classifyRetry({...input,conclusion}).retry,false);
});

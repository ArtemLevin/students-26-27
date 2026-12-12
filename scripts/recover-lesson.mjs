import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {publishLesson,ROOT} from './publish-lesson.mjs';
import {validateManifest,git,planSources,publisherPaths,assertPublisherPlan,targetPath} from '../pipeline/student/recovery/plan.mjs';
import {changedPaths,readOptional,verifyRecovery,verifyBundle,sha256} from '../pipeline/student/recovery/verify.mjs';

// Run only on a detached disposable checkout, with a pinned base. This wrapper
// delegates the actual publication transaction and postflight to the publisher.
const [manifestPath,flag,baseSha,outputPath]=process.argv.slice(2);
assert.equal(flag,'--disposable-checkout','Usage: node scripts/recover-lesson.mjs MANIFEST --disposable-checkout BASE_SHA OUTPUT_JSON');
assert.match(baseSha,/^[0-9a-f]{40}$/);
assert.ok(outputPath&&path.isAbsolute(outputPath),'Output must be an absolute path outside the checkout');
const root=ROOT,output=path.resolve(outputPath);
assert.ok(!output.startsWith(root+path.sep)&&output!==root,'Output must be outside checkout');
assert.match(manifestPath,/^docs\/lesson-recovery\/[a-z0-9_-]+\.json$/);
assert.equal(spawnSync('git',['symbolic-ref','-q','HEAD'],{cwd:root}).status,1,'Use a detached disposable checkout');
assert.equal(spawnSync('git',['merge-base','--is-ancestor',baseSha,'HEAD'],{cwd:root}).status,0,'Pinned base is not an ancestor');
assert.deepEqual(changedPaths(root),[],'Checkout must be clean');
const checkoutSha=git(root,['rev-parse','HEAD']).trim();
const manifest=JSON.parse(fs.readFileSync(targetPath(root,manifestPath),'utf8'));
validateManifest(manifest);
const sources=planSources(root,manifest);
const paths=publisherPaths(root,manifest);
const before=new Map([...paths.allowed,...paths.protectedPaths].map(p=>[p,readOptional(root,p)]));
const intent=JSON.parse(sources.find(x=>x.path===manifest.intentPath).bytes.toString('utf8'));
assert.equal(intent.studentId,manifest.studentId);
assert.equal(intent.lessonDate,manifest.lessonDate);
assert.ok(intent.outcomes.every(x=>x.masteryClaim===null),'Mastery claim requires separate review');
for(const f of sources.filter(x=>x.kind==='create')){
  fs.mkdirSync(path.dirname(f.target),{recursive:true});
  fs.writeFileSync(f.target,f.bytes,{flag:'wx'});
}
const options={root,student:manifest.studentId,date:manifest.lessonDate,intentPath:manifest.intentPath};
const dry=await publishLesson({...options,dryRun:true});
assertPublisherPlan(dry,manifest,paths);
const applied=await publishLesson(options);
assertPublisherPlan(applied,manifest,paths);
assert.equal(applied.rolledBack,false);
assert.deepEqual([...applied.changedFiles].sort(),[...dry.changedFiles].sort(),'Dry-run/apply mismatch');
const outputs=verifyRecovery(root,paths,before,sources,dry.changedFiles,manifest.lessonDate);
// Replaying the same reviewed intent must be a true no-op.
const replay=await publishLesson({...options,dryRun:true});
assertPublisherPlan(replay,manifest,paths);
assert.deepEqual(replay.changedFiles,[]);
const replayApplied=await publishLesson(options);
assertPublisherPlan(replayApplied,manifest,paths);
assert.equal(replayApplied.rolledBack,false);
assert.deepEqual(replayApplied.changedFiles,[]);
const replayOutputs=verifyRecovery(root,paths,before,sources,dry.changedFiles,manifest.lessonDate);
assert.deepEqual(replayOutputs,outputs,'Replay changed output bytes');
verifyBundle(outputs,outputs.map(x=>x.path));
const result={version:1,baseSha,checkoutSha,sourceSha:manifest.sourceSha,archiveRef:manifest.archiveRef,studentId:manifest.studentId,lessonDate:manifest.lessonDate,sourceFiles:sources.map(({path,blobSha,kind,bytes})=>({path,blobSha,kind,bytes:bytes.length,sha256:sha256(bytes)})),publisher:{dry,applied,replay:replayApplied},outputs};
fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
// The artifact contains all bytes. Log only generated outputs in bounded chunks
// so a GitHub connector can independently verify and transfer exact bytes.
console.log('RECOVERY_RESULT '+JSON.stringify({...result,outputs:outputs.map(({base64,...rest})=>rest)}));
for(const file of outputs.filter(x=>paths.allowed.has(x.path))){
  const chunks=file.base64.match(/.{1,4096}/g)||[];
  console.log('RECOVERY_FILE '+JSON.stringify({path:file.path,sha256:file.sha256,bytes:file.bytes,chunks:chunks.length}));
  for(let i=0;i<chunks.length;i++)console.log('RECOVERY_CHUNK '+JSON.stringify({path:file.path,index:i,total:chunks.length,base64:chunks[i]}));
}

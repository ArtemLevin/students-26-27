import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {normalizeLessonDate} from '../../../scripts/publish-lesson.mjs';
import {validateStudentContractData} from '../contract.mjs';

// A reviewed manifest is an explicit, date-scoped allowlist; old generated
// registry, metadata, KTP and mastery files are never imported from the archive.
export function validateManifest(m){
  assert.equal(m?.version,1,'Unsupported recovery manifest');
  assert.match(m.studentId,/^[a-z][a-z0-9_]*$/);
  assert.match(m.sourceSha,/^[0-9a-f]{40}$/);
  assert.match(m.archiveRef,/^archive\/backlog-\d{8}-pr-\d+$/);
  const {iso,base}=normalizeLessonDate(m.lessonDate);
  assert.equal(m.lessonDate,iso);
  const prefix='students/'+m.studentId+'/';
  const intents=['publication-intents/'+iso+'.json','site/data/publication-intents/'+iso+'.json','site/data/lesson-publication-intents/'+iso+'.json'].map(p=>prefix+p);
  intents.push('pipeline/publication-intents/'+m.studentId+'/'+iso+'.json');
  const allowed=new Set([
    ...['site/'+base+'.html','site/'+base+'-lab.html',
    'pdf_docs/'+base+'.pdf','tex_docs/'+base+'.tex','images/'+base+'.png',
    'site/data/practice-publications/'+iso+'.json'].map(p=>prefix+p),...intents
  ]);
  assert.ok(Array.isArray(m.files)&&m.files.length>0);
  const seen=new Set();
  for(const f of m.files){
    assert.ok(allowed.has(f.path),'Path outside source allowlist: '+f.path);
    assert.ok(!seen.has(f.path),'Duplicate source path: '+f.path);
    assert.match(f.blobSha,/^[0-9a-f]{40}$/);
    seen.add(f.path);
  }
  assert.ok(seen.has(prefix+'site/'+base+'.html'),'Missing lesson HTML');
  assert.ok(intents.includes(m.intentPath)&&seen.has(m.intentPath),'Missing reviewed intent');
  assert.equal(intents.filter(p=>seen.has(p)).length,1,'Multiple intents');
  assert.ok(Array.isArray(m.reviewedWarnings)&&m.reviewedWarnings.every(x=>typeof x==='string'));
  return {prefix,iso,base};
}

export function git(root,args,{binary=false}={}){
  return execFileSync('git',args,{cwd:root,encoding:binary?null:'utf8',maxBuffer:64*1024*1024});
}

// Check every ancestor before creating a file, rejecting symlink traversal.
export function targetPath(root,relative){
  assert.ok(typeof relative==='string'&&relative.length>0&&!path.isAbsolute(relative)&&!relative.includes('\\'));
  const parts=relative.split('/');
  assert.ok(parts.every(p=>p&&p!=='.'&&p!=='..'));
  let current=path.resolve(root);
  for(const part of parts){
    current=path.join(current,part);
    const stat=fs.lstatSync(current,{throwIfNoEntry:false});
    assert.ok(!stat?.isSymbolicLink(),'Symlink in recovery path: '+relative);
  }
  return current;
}

// A file may already be in main, but differing bytes are a conflict.
export function classifySource(existing,archived,relative){
  if(existing===null)return 'create';
  assert.ok(existing.equals(archived),'Existing source conflict: '+relative);
  return 'unchanged';
}

export function planSources(root,manifest){
  validateManifest(manifest);
  // actions/checkout fetches branch refs under refs/remotes/origin; a local
  // disposable clone can also contain the explicit archive branch.
  const refs=['refs/remotes/origin/'+manifest.archiveRef,'refs/heads/'+manifest.archiveRef];
  const found=refs.filter(ref=>{
    try{git(root,['show-ref','--verify','--quiet',ref]);return true;}catch{return false;}
  });
  assert.ok(found.length,'Archive ref is not fetched');
  for(const ref of found)assert.equal(git(root,['rev-parse','--verify',ref+'^{commit}']).trim(),manifest.sourceSha,'Archive ref moved');
  return manifest.files.map(f=>{
    const row=git(root,['ls-tree',manifest.sourceSha,'--',f.path]).trim();
    assert.equal(row,'100644 blob '+f.blobSha+'\t'+f.path,'Archived blob/mode mismatch: '+f.path);
    const bytes=git(root,['cat-file','blob',f.blobSha],{binary:true});
    const target=targetPath(root,f.path);
    const stat=fs.lstatSync(target,{throwIfNoEntry:false});
    assert.ok(!stat||stat.isFile(),'Source target is not a regular file: '+f.path);
    const kind=classifySource(stat?fs.readFileSync(target):null,bytes,f.path);
    return {...f,target,bytes,kind};
  });
}

export function publisherPaths(root,manifest){
  const {prefix,iso}=validateManifest(manifest);
  const contract=validateStudentContractData(JSON.parse(fs.readFileSync(targetPath(root,prefix+'student-contract.json'),'utf8')),{studentId:manifest.studentId});
  const registry=prefix+contract.lessons.registry;
  const metadata=prefix+contract.lessons.metadataDir+'/'+iso+'.lesson.json';
  const ktp=prefix+contract.planning.state;
  const cache=[path.posix.join(path.posix.dirname(registry),'dashboard.js'),path.posix.join(path.posix.dirname(registry),'index.html')];
  const protectedPaths=[prefix+'student-contract.json',prefix+contract.planning.plan,prefix+contract.competencies.catalog,prefix+contract.competencies.mastery];
  for(const p of [registry,metadata,ktp,...cache,...protectedPaths])targetPath(root,p);
  return {registry,metadata,ktp,cache,protectedPaths,allowed:new Set([registry,metadata,ktp,...cache])};
}

// Conservative backlog mode only: no inferred KTP or mastery decisions.
export function assertPublisherPlan(plan,manifest,paths){
  assert.equal(plan.executable,true,'Publisher plan is blocked');
  assert.deepEqual(plan.reviewItems,[]);
  assert.deepEqual(plan.conflicts,[]);
  assert.deepEqual(plan.ktpChanges,{});
  assert.deepEqual(plan.masteryChanges,{});
  assert.deepEqual([...plan.warnings].sort(),[...manifest.reviewedWarnings].sort(),'Unreviewed or changed warnings');
  assert.equal(new Set(plan.changedFiles).size,plan.changedFiles.length);
  for(const file of plan.changedFiles)assert.ok(paths.allowed.has(file),'Protected or unexpected publisher write: '+file);
}

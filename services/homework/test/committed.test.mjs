import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {committedSnapshot} from '../committed.mjs';

test('only committed student blobs enter the public export',t=>{
  const cwd=mkdtempSync(join(tmpdir(),'haos-git-'));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',args,{cwd});
  git('init','-q');
  const folder=join(cwd,'students/demo/homework/2026-12-13');
  mkdirSync(folder,{recursive:true});
  const task={stream:'exercise',number:1,part:0,statement:'2+3',obligation:null};
  const source=join(folder,'checklist-input.json');
  writeFileSync(source,JSON.stringify({teacherKey:null,timezone:null,hasFigures:false,
    plan:{version:1,studentKey:null,checklistId:null,subject:'math',mode:'A',days:[{exercises:1,formulas:0,parts:[]}]},
    blocks:[{tasks:[task]}]}));
  git('add','-f','students');
  git('-c','user.name=fixture','-c','user.email=fixture@example.org','-c','commit.gpgsign=false','commit','-qm','lesson');
  writeFileSync(join(folder,'review-input.json'),JSON.stringify({format:'haos-unbound-1',rows:[
    {...task,status:'CORRECT',answerVerdict:'correct',solutionVerdict:'correct'}]}));
  writeFileSync(join(cwd,'students/demo/student-contract.json'),JSON.stringify({studentId:'demo',studentName:'Private draft'}));
  writeFileSync(source,'{');
  const {data}=committedSnapshot(cwd);
  assert.equal(data.works[0].display,'demo');
  assert.equal(data.works[0].items[0].status,'UNKNOWN');
  assert.ok(!data.works[0].review);
});

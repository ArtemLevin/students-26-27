import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {discoverPracticeStudentSpecs, ROOT} from './validate-configs.mjs';
import {validateStudentContractData} from '../../pipeline/student/contract.mjs';

// A sparse checkout must never silently omit a tracked student contract.
export function verifyPracticeCheckout(root=ROOT){
  const tracked=execFileSync('git',['ls-files','-z','--','students/*/student-contract.json'],{cwd:root,encoding:'utf8'}).split('\0').filter(f=>/^students\/[^/]+\/student-contract\.json$/.test(f)).sort();
  assert.ok(tracked.length,'No tracked student contracts found');
  const expected=[];
  for(const file of tracked){
    const student=file.split('/')[1];
    const target=path.join(root,file);
    assert.ok(fs.existsSync(target),`Tracked contract missing from checkout: ${file}`);
    const contract=validateStudentContractData(JSON.parse(fs.readFileSync(target,'utf8')),{studentId:student});
    if(contract.practice.config!==null){
      expected.push(student);
      for(const source of [contract.competencies.catalog,contract.lessons.registry,contract.practice.config]){
        assert.ok(fs.existsSync(path.join(root,'students',student,source)),`Practice input missing from checkout: ${student}/${source}`);
      }
    }
  }
  assert.deepEqual(Object.keys(discoverPracticeStudentSpecs(root)).sort(),expected.sort(),'Sparse practice inventory differs from tracked contracts');
  return {contracts:tracked.length,practiceStudents:expected.length};
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href)console.log(JSON.stringify(verifyPracticeCheckout()));

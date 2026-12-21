import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {context,stageLesson} from './lesson-stage.mjs';
import {page} from './test-pdf.mjs';

// Exercise the real historical registries without writing into a student's directory.
const roster=fs.readFileSync('teacher/index.html','utf8');
const ids=new Set([...roster.matchAll(/href="\.\.\/students\/([a-z0-9_]+)\/site\/index\.html"/g)].map(m=>m[1]));
assert.equal(ids.size,25);
for(const student of ids)test('Isolated teacher preview · '+student,()=>{
  const repository=process.cwd();
  const {catalog,practice}=context(repository,student);
  const input={student,repository,pdf:page(),tex:Buffer.from('\\begin{document}test\\end{document}'),
    form:{lessonDate:'2099-12-20',title:'Проверка',skills:[
      {competencyId:[...catalog.ids][0],relation:'practiced',basis:'Задание 1'}
    ]},confirmation:{confirmed:true,practice:'none'}};
  const {summary,files}=stageLesson(input);
  assert.equal(summary.studentId,student);
  assert.equal(summary.latest,input.form.lessonDate);
  assert.ok(files.every(f=>f.path.startsWith('students/'+student+'/')));
  assert.equal(files.some(f=>f.path.includes('/practice-publications/')),practice);
  assert.ok(files.some(f=>f.path.endsWith('/20.12.99.html')));
});

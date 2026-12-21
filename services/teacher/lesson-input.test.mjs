import {mkdtempSync, rmSync, writeFileSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {previewFile} from '../../scripts/preview-teacher-lesson.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {loadCompetencyCatalog} from '../../pipeline/student/publication-contract.mjs';
import {loadJson} from '../../pipeline/student/contract.mjs';
import {marker, parseMarker} from '../homework/ui/source.mjs';
import {previewLesson, prepareLesson} from './lesson-input.mjs';

const file = name => fileURLToPath(new URL('../../students/filipp_luzianin/site/data/'+name, import.meta.url));
const studentId = 'filipp_luzianin';
const ctx = {studentId, subject:'physics', catalog:loadCompetencyCatalog(file('competency-catalog.json')),
  plan:loadJson(file('ktp-plan.json'))};
const skill = {competencyId:'phy9-kin-01-01',relation:'practiced',basis:'Задание 2'};
const data = {version:1,studentId,lessonDate:'2026-12-20',title:'Система отсчёта',skills:[skill]};
const block = (value=data) => '% LESSON_METADATA_BEGIN\n% '+JSON.stringify(value)+'\n% LESSON_METADATA_END\n';
const tex = s => Buffer.from('\\begin{document}\nТекст\n\\end{document}\n'+s);
const read = value => previewLesson(tex(block(value)),ctx);
const haos = {format:'haos-material-1',type:'checklist',assignmentId:studentId+'/'+data.lessonDate,
  input:{teacherKey:null,plan:{subject:'physics',studentKey:null,checklistId:null}}};
const yes = {confirmed:true};

test('UTF-8 BOM, Windows line endings and public HAOS survive preview',()=>{
  const bytes = Buffer.from('\ufeff'+tex(block()+marker(haos)).toString().replaceAll('\n','\r\n'));
  const before = Buffer.from(bytes);
  const draft = previewLesson(bytes,ctx);
  assert.equal(draft.hasHaos,true);
  assert.equal(draft.source,'tex');
  assert.deepEqual(draft.skills,[skill]);
  assert.deepEqual(bytes,before);
  assert.deepEqual(parseMarker(bytes.toString()),haos);
});

test('manual entry uses the same contract with no automatic mastery',()=>{
  const old = tex('');
  assert.equal(previewLesson(old,ctx).lessonDate,null);
  assert.throws(()=>prepareLesson(old,ctx,{},yes),/тему и дату/);
  const {title,lessonDate,skills} = data;
  const manual = prepareLesson(old,ctx,{title,lessonDate,skills},yes);
  assert.deepEqual(manual,prepareLesson(tex(block()),ctx,{},yes));
  assert.deepEqual(manual.intent.outcomes,[{...skill,decision:'apply',confidence:'exact',
    evidenceAnchor:'lesson-pdf',masteryClaim:null}]);
  assert.deepEqual(manual.intent.ktpMatches,[]);
});

test('review can change the title and relation, empty coverage needs consent',()=>{
  const bytes = tex(block());
  assert.throws(()=>prepareLesson(bytes,ctx,{}),/Подтвердите/);
  assert.throws(()=>prepareLesson(bytes,ctx,{skills:[]},yes),/без новых/);
  const empty = prepareLesson(bytes,ctx,{skills:[]},{...yes,allowEmpty:true});
  assert.deepEqual(empty.intent.outcomes,[]);
  assert.equal(empty.intent.warnings.length,1);
  const edited = prepareLesson(bytes,ctx,{title:' Тема ',skills:[{...skill,relation:'touched'}]},yes);
  assert.equal(edited.pdfTitle,'Тема');
  assert.equal(edited.intent.outcomes[0].relation,'touched');
});

test('KTP review stays visible, unknown plan entries fail validation',()=>{
  const item = {ktpId:ctx.plan.lessons[0].id,decision:'review',confidence:'probable',
    coverage:'partial',reason:'Требуется проверка'};
  const run = entry => prepareLesson(tex(block()),ctx,{},{...yes,ktpMatches:[entry]});
  assert.equal(run(item).needsReview,true);
  assert.throws(()=>run({...item,ktpId:'ktp-999999'}),/absent/);
});

test('HAOS student, date, subject and private keys cannot conflict',()=>{
  for (const patch of [{assignmentId:'other/2026-12-20'},{assignmentId:studentId+'/2026-12-19'},
    {subject:'math'},{type:'review'},{input:{teacherKey:'private'}}]) {
    assert.throws(()=>previewLesson(tex(block()+marker({...haos,...patch})),ctx));
  }
  assert.throws(()=>previewLesson(tex('% HAOS-BEGIN'),ctx),/HAOS/);
  assert.equal(previewLesson(tex(marker(haos)),ctx).lessonDate,data.lessonDate);
});

test('malformed markers, excessive size and invalid encoding fail closed',()=>{
  for (const s of [block()+block(),'% LESSON_METADATA_END',block().split('\n')[0],
    block().replace('% {','{'),block().replace('% {','% !{'),block({...data,title:'a'.repeat(65537)})]) {
    assert.throws(()=>previewLesson(tex(s),ctx));
  }
  for (const bytes of [Buffer.alloc(0),Buffer.from([255]),Buffer.from([0])]) {
    assert.throws(()=>previewLesson(bytes,ctx));
  }
});

test('cross-student catalog, client intent injection and date mismatch fail',()=>{
  const bytes = tex(block());
  assert.throws(()=>previewLesson(bytes,{...ctx,catalog:{...ctx.catalog,data:{studentId:'other'}}}));
  assert.throws(()=>previewLesson(bytes,ctx,{outcomes:[]}));
  assert.throws(()=>previewLesson(bytes,ctx,{lessonDate:'2026-12-21'}));
  assert.equal(read({...data,lessonDate:'2028-02-29'}).lessonDate,'2028-02-29');
});

for (const [label, patch] of Object.entries({
  version:{version:2},student:{studentId:'other'},date:{lessonDate:'2026-02-29'},
  private:{teacherNote:'private'},title:{title:'  '},control:{title:'a\nb'},
  duplicate:{skills:[skill,skill]},unknown:{skills:[{...skill,competencyId:'unknown'}]},
  assessed:{skills:[{...skill,relation:'assessed'}]},mastery:{skills:[{...skill,masteryClaim:4}]},
  evidence:{skills:[{...skill,basis:''}]}
})) test('reject '+label,()=>assert.throws(()=>read({...data,...patch})));

test('pilot preview resolves skill names and leaves input directory intact',t=>{
  const dir = mkdtempSync(join(tmpdir(),'teacher-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path = join(dir,'урок 1.tex');
  const list = join(dir,'skills.json');
  writeFileSync(path,tex(''));
  writeFileSync(list,JSON.stringify([skill]));
  assert.deepEqual(previewFile([studentId,path]).missing,['title','lessonDate']);
  const result = previewFile([studentId,path,'--date',data.lessonDate,'--title',data.title,'--skills',list]);
  assert.ok(result.skills[0].title);
  assert.deepEqual(result.missing,[]);
  assert.equal(result.requiresConfirmation,true);
  assert.throws(()=>previewFile(['other',path]));
  assert.deepEqual(readdirSync(dir).sort(),['skills.json','урок 1.tex']);
});

import {attachChecklist,checkChecklist} from '../../scripts/checklist-skills.mjs';

test('checklist generator preserves Windows bytes, HAOS and teacher coverage intent',()=>{
  const original=Buffer.from('\ufeff'+tex(marker(haos)).toString().replaceAll('\n','\r\n'));
  const output=attachChecklist(original,data,ctx,data.lessonDate);
  assert.deepEqual(output.subarray(0,original.length),original);
  assert.deepEqual(parseMarker(output.toString()),haos);
  assert.deepEqual(checkChecklist(output,ctx,data.lessonDate).skills,data.skills);
  const {intent}=prepareLesson(output,ctx,{},yes);
  assert.equal(intent.outcomes[0].competencyId,skill.competencyId);
  assert.equal(intent.outcomes[0].masteryClaim,null);
  assert.throws(()=>attachChecklist(output,data,ctx,data.lessonDate));
  assert.throws(()=>checkChecklist(output,ctx,'2026-12-19'));
});

test('generated checklist rejects mismatched identity, date, invented skills and mastery',()=>{
  for(const patch of [{studentId:'other'},{lessonDate:'2026-12-19'},
    {skills:[{...skill,competencyId:'unknown'}]},{skills:[skill,skill]},
    {skills:[{...skill,relation:'assessed'}]},{skills:[{...skill,basis:''}]},
    {skills:[{...skill,masteryClaim:4}]}]){
    assert.throws(()=>attachChecklist(tex(marker(haos)),{...data,...patch},ctx,data.lessonDate));
  }
  const empty=attachChecklist(tex(''),{...data,skills:[]},ctx,data.lessonDate);
  assert.throws(()=>prepareLesson(empty,ctx,{},yes),/без новых/);
});

test('public HAOS accepts null and unknown and still verifies statements',async()=>{
  const {validatePublic}=await import('./publication.mjs');
  const statement='Найдите скорость тела.';
  const build=(obligation,task=statement)=>Buffer.from('\\begin{document}\n\\pagehead{Тренировочный блок}\n\\begin{enumerate}\n\\item '+statement+
    '\n\\end{enumerate}\n\\pagehead{Ответы}\n\\end{document}\n'+marker({...haos,input:{
      teacherKey:null,timezone:null,hasFigures:false,
      plan:{version:1,studentKey:null,checklistId:null,subject:'physics',mode:'A',
        days:[{exercises:1,formulas:0,parts:[]}]},
      blocks:[{tasks:[{stream:'exercise',number:1,part:0,statement:task,obligation}]}]
    }}));
  const verify=bytes=>validatePublic(bytes,data.lessonDate,studentId);
  await verify(build(null));
  await verify(build('unknown'));
  const {decode,describe}=await import('../homework/materials.mjs');
  const file=describe('students/'+studentId+'/tex_docs/20.12.26.tex');
  assert.deepEqual(decode(file,build('unknown')),decode(file,build(null)));
  await assert.rejects(verify(build('invalid')));
  await assert.rejects(verify(build('unknown','Другая задача.')),/текст заданий/);
  await assert.rejects(verify(build(null,'Другая задача.')),/текст заданий/);
});

test('HAOS normalizes mixed obligations in all blocks without rewriting unrelated values',()=>{
  const values=['unknown','required',null,'optional','unknown'];
  const tasks=values.map(obligation=>({obligation,statement:'unknown'}));
  const input={blocks:[{tasks:tasks.slice(0,2)},{tasks:tasks.slice(2)}]};
  const raw=marker({...haos,input});
  const result=parseMarker(raw).input.blocks.flatMap(b=>b.tasks);
  assert.deepEqual(result.map(t=>t.obligation),[null,'required',null,'optional',null]);
  assert.ok(result.every(t=>t.statement==='unknown'));
  assert.deepEqual(parseMarker(marker({...haos,type:'review',input})).input,input);
});

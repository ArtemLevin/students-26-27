import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {stageLesson} from './lesson-stage.mjs';
import {pdfScope} from '../../scripts/ci/pdf-lesson.mjs';
import {parseLessonRegistrySource} from '../../pipeline/student/publication-contract.mjs';

const student = 'filipp_luzianin';
const dir = 'students/'+student+'/';
const site = dir+'site/';
const index = site+'index.html', registry = site+'lesson-registry.js';
const source = fileURLToPath(new URL('../../',import.meta.url));
const git = (cwd,...args)=>execFileSync('git',['-c','user.name=Test','-c','user.email=test@example.invalid',
  '-c','core.autocrlf=false',...args],{cwd,encoding:'utf8'}).trim();

// Build a one-page PDF with a real xref so pdfinfo can validate it without a TeX installation.
function page() {
  let s = '%PDF-1.4\n';
  const offsets = [];
  for (const body of ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << >> >>']) {
    offsets.push(s.length);
    s += offsets.length+' 0 obj\n'+body+'\nendobj\n';
  }
  const pos = s.length;
  s += 'xref\n0 4\n0000000000 65535 f \n';
  for (const offset of offsets) s += String(offset).padStart(10,'0')+' 00000 n \n';
  return Buffer.from(s+'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n'+pos+'\n%%EOF\n');
}

// Use the pilot contract and layout with a separate, disposable Git history.
function fixture(t) {
  const repository = fs.mkdtempSync(path.join(os.tmpdir(),'pilot repo '));
  t.after(()=>fs.rmSync(repository,{recursive:true,force:true}));
  const write = (p,bytes)=>{
    const dest = path.join(repository,p);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,bytes);
  };
  const copy = p=>write(p,fs.readFileSync(path.join(source,p)));
  for (const p of [dir+'student-contract.json',index,registry,...['ktp-state','ktp-plan','competency-catalog','mastery-state']
    .map(name=>site+'data/'+name+'.json')]) copy(p);
  for (const name of fs.readdirSync(path.join(source,site,'data/lessons')).filter(n=>n.endsWith('.lesson.json'))) {
    const p = site+'data/lessons/'+name;
    copy(p);
    const {materials} = JSON.parse(fs.readFileSync(path.join(source,p)));
    copy(site+materials.html);
    for (const [kind,ref] of Object.entries(materials)) if (kind!=='html') write(site+ref,'fixture');
  }
  git(repository,'init','-q');
  function commit(files=[]) {
    for (const f of files) write(f.path,f.content);
    git(repository,'add','.');
    git(repository,'commit','-qm','fixture');
  }
  commit();
  const input = {repository,student,pdf:page(),tex:Buffer.from('\\begin{document}test\\end{document}'),
    form:{lessonDate:'2099-12-20',title:'Путь < 5 км & время',
      skills:[{competencyId:'phy9-kin-01-03',relation:'practiced',basis:'Задание 1'}]},confirmation:{confirmed:true}};
  return {input,commit,write,repository};
}

test('new lesson, backfill, retry and strict CI scope',t=>{
  const {input,commit,repository} = fixture(t);
  const original = p=>fs.readFileSync(path.join(repository,p),'utf8');
  const first = stageLesson(input);
  const files = new Map(first.files.map(f=>[f.path,f.content.toString()]));
  assert.match(files.get(index),/Путь &lt; 5 км &amp; время/);
  assert.match(files.get(index),/latest-lesson-link" href="20.12.99.html"/);
  assert.match(first.summary.maps,/radial \+ matrix/);
  assert.deepEqual(first.summary.changes.mastery,{});
  assert.equal(first.summary.latest,input.form.lessonDate);
  assert.equal(git(repository,'status','--porcelain'),'');
  assert.equal(stageLesson({...input,expectedId:first.summary.id}).summary.id,first.summary.id);
  const scope = ()=>pdfScope([...files.keys()],(p,rev)=>rev==='base'?original(p):files.get(p),()=>false);
  assert.ok(scope().pdf);
  const html = files.get(index);
  files.set(index,html+'<script>other()</script>');
  assert.equal(scope(),null);
  files.set(index,html.replace(/lesson-registry.js\?v=\w+/,'lesson-registry.js?v=00000000'));
  assert.equal(scope(),null);
  commit(first.files);
  assert.deepEqual(stageLesson(input).files,[]);
  assert.throws(()=>stageLesson({...input,tex:Buffer.from('changed')}),/другим содержимым/);
  assert.throws(()=>stageLesson({...input,form:{...input.form,title:'Изменено'}}),/Конфликт/);
  const backfill = stageLesson({...input,form:{...input.form,lessonDate:'2099-12-18',title:'Ранее'}});
  const get = p=>backfill.files.find(f=>f.path===p).content.toString();
  assert.deepEqual(Array.from(parseLessonRegistrySource(get(registry))).slice(0,2).map(r=>r.date),['2099-12-20','2099-12-18']);
  assert.equal(backfill.summary.latest,input.form.lessonDate);
  assert.notEqual(get(index),original(index));
  assert.equal(get(index).replace(/\?v=[a-f0-9]{16}/,'?v=X'),original(index).replace(/\?v=[a-f0-9]{16}/,'?v=X'));
});

test('reject stale previews, malformed PDFs and cross-cabinet requests without touching worktree',t=>{
  const {input,repository,write} = fixture(t);
  write(index,'uncommitted');
  const status = git(repository,'status','--porcelain');
  const {summary} = stageLesson(input);
  assert.throws(()=>stageLesson({...input,expectedId:summary.id,tex:Buffer.from('changed')}),/устарел/);
  assert.throws(()=>stageLesson({...input,pdf:Buffer.from('%PDF-1.4\n%%EOF')}),/PDF/);
  assert.throws(()=>stageLesson({...input,student:'other'}),/Пилот/);
  assert.equal(git(repository,'status','--porcelain'),status);
  assert.equal(fs.readFileSync(path.join(repository,index),'utf8'),'uncommitted');
});

test('unsupported layout discards staged assets and leaves the original HEAD intact',t=>{
  const {input,repository,write,commit} = fixture(t);
  // Reject an unknown layout after staging both uploads, before applying a plan.
  const broken = fs.readFileSync(path.join(repository,index),'utf8').replace('ТЕКУЩАЯ ТЕМА','OTHER');
  write(index,broken);
  commit();
  const head = git(repository,'rev-parse','HEAD');
  assert.throws(()=>stageLesson(input),/pilot index template/);
  assert.equal(git(repository,'rev-parse','HEAD'),head);
  assert.equal(git(repository,'status','--porcelain'),'');
  assert.ok(!fs.existsSync(path.join(repository,site,'20.12.99.html')));
});

test('postflight scope failure discards generated pages, registry and both uploads',t=>{
  const {input,repository} = fixture(t);
  const before = fs.readFileSync(path.join(repository,registry));
  // Existing pdfScope rejects MathJax markers even in a plain title, after the temporary transaction.
  assert.throws(()=>stageLesson({...input,form:{...input.form,title:'MathJax'}}),/границы PDF/);
  assert.deepEqual(fs.readFileSync(path.join(repository,registry)),before);
  assert.equal(git(repository,'status','--porcelain'),'');
});

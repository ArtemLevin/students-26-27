import test from 'node:test';
import assert from 'node:assert/strict';
import {pdfScope, checkPdfLesson} from './pdf-lesson.mjs';

const student = 'sample_student', date = '2026-12-16';
const site = 'students/sample_student/site/', page = site+'16.12.26.html';
const ref = '../pdf_docs/16.12.26.pdf', pdf = 'students/sample_student/pdf_docs/16.12.26.pdf';
const registry = site+'lesson-registry.js';
const lesson = {date,href:'16.12.26.html',title:'Angles'};
const source = rows => 'export const LESSONS=[\n'+rows.map(row=>JSON.stringify(row)).join(',')+'\n];';
const before = {[registry]:source([]),[site+'index.html']:'dashboard.js?v=20261210'};
const after = {
  [page]:'<h1>Angles</h1><time datetime="'+date+'"></time><iframe src="'+ref+'" title="PDF"></iframe><a href="'+ref+'">PDF</a>',
  [registry]:source([lesson]),[site+'index.html']:'dashboard.js?v=20261216',
  [pdf]:'%PDF-1.6\n%%EOF'
};
function classify(files, old=before) {
  return pdfScope(Object.keys(files), (f,base) => (base ? old : files)[f], f=>Object.hasOwn(old,f));
}
function verify(files) {
  checkPdfLesson({student,date,read:f=>Buffer.from(files[f])});
}
test('static PDF publication with only cache and registry data changes',()=>{
  assert.equal(classify(after).pdf,true);
  verify(after);
});
test('mixed or dynamic changes retain browser checks',()=>{
  for (const path of ['shared/style.css',site+'data/competency-catalog.json',site+'16.12.26-lab.html',
    'students/else/site/16.12.26.html',site+'17.12.26.html',site+'main.js']) {
    assert.equal(classify({...after,[path]:'x'}),null);
  }
  for(const extra of ['<math>', '<script>', '<svg>', '<button onclick="x()">']) {
    assert.equal(classify({...after,[page]:after[page]+extra}),null);
    assert.equal(classify(after,{...before,[page]:extra}),null);
  }
  assert.equal(classify({...after,[registry]:after[registry]+'alert(1)'}),null);
  assert.equal(classify({...after,[site+'index.html']:'changed'}),null);
});
test('static checks reject broken files and archive links',()=>{
  for(const changes of [{[pdf]:'%PDF-truncated'}, {[registry]:source([])}, {[registry]:source([lesson,lesson])},
    {[registry]:source([{...lesson,href:'wrong.html'}])}, ...[ref,'<a ',date,'<h1>'].map(x=>({[page]:after[page].replace(x,'wrong')}))]) {
    assert.throws(()=>verify({...after,...changes}));
  }
});

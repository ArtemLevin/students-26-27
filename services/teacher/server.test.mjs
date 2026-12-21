import {page} from './test-pdf.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {startTeacher} from './server.mjs';

async function session(t) {
  const app=await startTeacher();
  t.after(()=>app.close());
  const first=await fetch(app.url,{redirect:'manual'});
  assert.equal(first.status,303);
  const cookie=first.headers.get('set-cookie').split(';')[0];
  const origin=new URL(app.url).origin;
  const get=path=>fetch(origin+'/teacher/'+path,{headers:{cookie}});
  const html=await (await get('')).text();
  const token=html.match(/name="atlas-session" content="(\w+)"/)[1];
  const post=(path,body,extra={})=>fetch(origin+'/teacher/api/'+path,{method:'POST',body,
    headers:{origin,cookie,'X-Atlas-Session':token,...extra}});
  return {app,origin,html,get,post};
}
function form() {
  const data=new FormData();
  data.set('student','filipp_luzianin');
  data.set('tex',new File(['\\begin{document}test\\end{document}'],'урок.tex'));
  return data;
}

test('launch once, protect the API and keep student pages on a separate origin',async t=>{
  const {app,origin,html,get,post}=await session(t);
  assert.equal((await fetch(app.url)).status,403);
  assert.equal((await fetch(origin+'/teacher/')).status,403);
  assert.equal((await get('.git/config')).status,404);
  assert.equal((await post('inspect',form(),{origin:'https://example.org'})).status,403);
  assert.equal((await post('inspect',form(),{'X-Atlas-Session':'missing'})).status,403);
  assert.equal((await post('publish',form())).status,404);
  assert.match(html,/id="lesson"/);
  for(const name of ['app.js','style.css','lesson.js','lesson.css']) assert.equal((await get(name)).status,200);
  const url=html.match(/href="([^"]+\/students\/filipp_luzianin\/site\/index.html)"/)[1];
  assert.notEqual(new URL(url).origin,origin);
  assert.equal((await fetch(url)).status,200);
  assert.equal((await fetch(new URL('/teacher/api/catalog',url))).status,404);
  assert.equal((await fetch(url.replace('site/index.html','homework/private.json'))).status,404);
});

test('manual draft, catalog, metadata and malformed uploads',async t=>{
  const {post,get}=await session(t);
  assert.ok((await (await get('api/catalog')).json()).skills.length>0);
  assert.equal((await (await post('inspect',form())).json()).source,'manual');
  const data=form();
  const meta={version:1,studentId:'filipp_luzianin',lessonDate:'2099-12-20',title:'Тема',skills:[]};
  data.set('tex',new File(['% LESSON_METADATA_BEGIN\n% '+JSON.stringify(meta)+'\n% LESSON_METADATA_END'],'урок.tex'));
  assert.equal((await (await post('inspect',data)).json()).title,meta.title);
  data.set('student','other');
  assert.equal((await post('inspect',data)).status,422);
  data.append('student','filipp_luzianin');
  assert.equal((await post('inspect',data)).status,400);
  const bad=form();
  bad.set('form','{}');
  bad.set('pdf',new File(['bad'],'урок.pdf'));
  assert.equal((await post('preview',bad)).status,422);
});

test('full HTTP preview checks both maps and returns a summary without publishing',async t=>{
  const {post}=await session(t);
  const data=form();
  const meta={version:1,studentId:'filipp_luzianin',lessonDate:'2099-12-20',title:'Путь и время',
    skills:[{competencyId:'phy9-kin-01-03',relation:'practiced',basis:'Задание 1'}]};
  data.set('tex',new File(['% LESSON_METADATA_BEGIN\n% '+JSON.stringify(meta)+'\n% LESSON_METADATA_END'],'урок.tex'));
  data.set('form','{}');
  data.set('confirmed','true');
  data.set('pdf',new File([page()],'урок.pdf'));
  const r=await post('preview',data);
  const summary=await r.json();
  assert.equal(r.status,200,summary.error);
  assert.match(summary.maps,/radial \+ matrix/);
  assert.equal(summary.date,meta.lessonDate);
  assert.ok(summary.files.some(f=>f.path.endsWith('/20.12.99.html')));
  assert.ok(summary.files.every(f=>!Object.hasOwn(f,'content')));
});

test('changing cabinets changes the catalog and rejects a different student in TeX',async t=>{
  const {post,get}=await session(t);
  const target='nadya_klimenko';
  const info=await (await get('api/catalog?student='+target)).json();
  assert.equal(info.studentId,target);
  assert.equal(info.subject,'math');
  assert.ok(info.skills.length>0);
  assert.equal((await get('api/catalog?student=unknown')).status,422);
  const data=form();
  data.set('student',target);
  const meta={version:1,studentId:'filipp_luzianin',lessonDate:'2099-12-20',title:'Тема',skills:[]};
  data.set('tex',new File(['% LESSON_METADATA_BEGIN\n% '+JSON.stringify(meta)+'\n% LESSON_METADATA_END'],'test.tex'));
  assert.equal((await post('inspect',data)).status,422);
});

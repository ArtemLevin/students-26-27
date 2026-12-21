import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {programs} from './programs.mjs';
import {updateRoster,roster,directory,cabinetRoot,privateRoot} from './roster.mjs';
import {stageLesson,context} from './lesson-stage.mjs';
import {page} from './test-pdf.mjs';
import {startTeacher} from './server.mjs';

const html=fs.readFileSync('teacher/index.html','utf8');
function fixture(t){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'teacher-test-')));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',args,{cwd:root,stdio:'pipe'});
  git('init','-q');
  for(const name of ['pipeline/migration/baseline.json','design-system/STUDENT_ROSTER.md']){
    fs.mkdirSync(path.join(root,path.dirname(name)),{recursive:true});
    fs.copyFileSync(name,path.join(root,name));
  }
  git('add','.');
  git('-c','user.name=Teacher','-c','user.email=test@example.invalid','commit','--allow-empty','-qm','Fixture');
  return root;
}
const add=p=>({action:'add',id:'test_'+p.key,name:'Тест Пример',key:p.key,grade:p.grade||11,sections:p.groups.map(g=>g.id)});
test('All grade and exam templates support an isolated first lesson and both maps',t=>{
  const root=fixture(t);
  assert.equal(new Set(programs.map(p=>p.key)).size,28);
  for(const subject of ['math','chemistry','physics']){
    for(const track of [5,6,7,8,9,10,11,'oge',...subject==='math'?['base','profile']:['ege']])
      assert.ok(programs.some(p=>p.key===subject+'_'+track));
  }
  for(const p of programs){
    const data=add(p),student=data.id;
    updateRoster(root,html,data);
    const ctx=context(cabinetRoot(root,student),student);
    assert.equal(ctx.subject,p.subject);
    assert.equal(ctx.catalog.ids.size,p.groups.flatMap(g=>g.items).length);
    const input={student,repository:root,pdf:page(),tex:Buffer.from('\\begin{document}test\\end{document}'),
      form:{lessonDate:'2026-12-21',title:'Тест',skills:[{competencyId:[...ctx.catalog.ids][0],relation:'practiced',basis:'Задание 1'}]},
      confirmation:{confirmed:true,practice:'none'}};
    const {summary,files}=stageLesson(input);
    assert.ok(summary.newCabinet);
    assert.match(summary.maps,/1 covered, 0 rated/);
    assert.ok(files.every(f=>f.path.startsWith('students/'+student+'/')||['pipeline/migration/baseline.json','design-system/STUDENT_ROSTER.md'].includes(f.path)));
    assert.equal(new Set(files.map(f=>f.path)).size,files.length);
    assert.equal(fs.existsSync(path.join(root,'students')),false);
  }
  const schema='design-system/fingerprint.schema.json';
  fs.mkdirSync(path.join(privateRoot(root),'design-system'));
  fs.copyFileSync(schema,path.join(privateRoot(root),schema));
  execFileSync(process.execPath,[path.resolve('design-system/test-contract.mjs')],{cwd:privateRoot(root)});
});
test('Reject unsafe or conflicting drafts, preserve only requested sections, restore multi-subject cards',t=>{
  const root=fixture(t),data=add(programs[0]);
  for(const invalid of [{id:'../test'},{id:'con'},{name:'<script>'},{sections:[]},{id:'anna_bannova'},{grade:10},{key:'missing'}])
    assert.throws(()=>updateRoster(root,html,{...data,...invalid}));
  updateRoster(root,html,{...data,sections:data.sections.slice(0,1)});
  assert.throws(()=>updateRoster(root,html,data));
  assert.equal(context(privateRoot(root),data.id).catalog.data.groups.length,1);
  const id='volodia_khachaturian';
  updateRoster(root,html,{action:'archive',id});
  assert.ok(!directory(root,html).includes(id));
  assert.equal(roster(root,html).archive.length,1);
  updateRoster(root,html,{action:'restore',id});
  assert.ok(directory(root,html).includes(id+'_math/site/index.html'));
});
test('Authenticated HTTP directory persists creation, archive and recovery',async t=>{
  const root=fixture(t),service=await startTeacher(root);
  t.after(()=>service.close());
  const first=await fetch(service.url,{redirect:'manual'});
  const cookie=first.headers.get('set-cookie').split(';')[0],origin=new URL(service.url).origin;
  const get=path=>fetch(origin+'/teacher/'+path,{headers:{cookie}});
  const token=(await (await get('')).text()).match(/name="atlas-session" content="(\w+)"/)[1];
  const post=(body,csrf=token)=>fetch(origin+'/teacher/api/roster',{method:'POST',
    headers:{cookie,origin,'Content-Type':'application/json','X-Atlas-Session':csrf},body:JSON.stringify(body)});
  const data={...add(programs.at(-1)),confirmed:true};
  assert.equal((await post(data,'invalid')).status,403);
  assert.equal((await post({...data,confirmed:false})).status,400);
  assert.equal((await post(data)).status,200);
  assert.equal((await post(data)).status,409);
  const content=await (await get('')).text();
  const link=content.match(/href="([^"]+\/students\/test_chemistry_ege\/site\/index.html)"/)[1];
  assert.equal((await fetch(link)).status,200);
  assert.equal((await (await get('api/catalog?student='+data.id)).json()).subject,'chemistry');
  const current=async()=> (await (await get('api/roster?student='+data.id)).json()).current;
  const before=await current();
  const edit={...data,action:'edit',revision:before.revision,skills:[before.groups[0].items[0].id],sections:[before.groups[0].id]};
  assert.equal((await post(edit)).status,200);
  const reopened=await current();
  assert.ok(reopened.pending);
  assert.equal(reopened.groups[0].items.length,1);
  assert.equal((await post(edit)).status,409);
  assert.equal((await post({...data,action:'discard',version:reopened.pending})).status,200);
  assert.equal((await current()).revision,before.revision);
  assert.equal((await post({...data,action:'archive'})).status,200);
  assert.ok(!(await (await get('')).text()).includes(data.id));
  assert.equal((await post({...data,action:'restore'})).status,200);
  assert.ok((await (await get('')).text()).includes(data.id));
});

test('A published student receives a second lesson without bootstrapping again',t=>{
  const root=fixture(t),data=add(programs.at(-1)),student=data.id;
  updateRoster(root,html,data);
  const input={student,repository:root,pdf:page(),tex:Buffer.from('\\begin{document}test\\end{document}'),
    form:{lessonDate:'2026-12-20',title:'Тест',skills:[{competencyId:programs.at(-1).groups[0].items[0].id,
      relation:'practiced',basis:'Задание 1'}]},confirmation:{confirmed:true}};
  const first=stageLesson(input);
  assert.equal(stageLesson({...input,expectedId:first.summary.id}).summary.id,first.summary.id);
  for(const file of first.files){
    const target=path.join(root,file.path);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,file.content);
  }
  execFileSync('git',['add','.'],{cwd:root});
  execFileSync('git',['-c','user.name=Teacher','-c','user.email=test@example.invalid','commit','-qm','Initial lesson'],{cwd:root});
  assert.ok(stageLesson(input).summary.repeated);
  input.form.lessonDate='2026-12-21';
  const next=stageLesson(input);
  assert.ok(!next.summary.newCabinet);
  assert.ok(next.files.every(f=>f.path.startsWith('students/'+student+'/')));
  assert.equal(next.summary.latest,input.form.lessonDate);
});

import {createHash} from 'node:crypto';
import {units} from './catalogs/extensions.mjs';

test('Preserve every legacy section and skill ID from the 3403-entry v1 catalog',()=>{
  const legacy=programs.map(p=>[p.key,p.groups.filter(g=>/^g\d+$/.test(g.id.slice(p.key.length+1)))
    .map(g=>[g.id,...g.items.map(i=>i.id)])]);
  assert.equal(legacy.flatMap(([,groups])=>groups.flatMap(([, ...ids])=>ids)).length,3403);
  assert.equal(createHash('sha256').update(JSON.stringify(legacy)).digest('hex'),
    '06d621758718bc6b741cc0e097c2d592dd5eb463204178b0550a217ca6b3a9b1');
});

test('Section and skill titles are distinct within each program and all units have destinations',()=>{
  const normalize=s=>s.trim().toLowerCase().replaceAll('ё','е').replace(/\s+/g,' ');
  for(const unit of units)for(const key of unit.courses)
    assert.ok(programs.some(p=>p.key===key&&p.groups.some(g=>g.id===key+'_'+unit.code)),key);
  for(const p of programs){
    const items=p.groups.flatMap(g=>g.items);
    for(const list of [p.groups.map(g=>g.id),p.groups.map(g=>normalize(g.name)),items.map(i=>i.id),items.map(i=>normalize(i.title))]){
      assert.equal(new Set(list).size,list.length,p.key);
      assert.ok(list.every(Boolean));
    }
    assert.ok(p.groups.every(g=>g.items.length>0));
  }
});

test('Grade 8 physics keeps optional optics separate from core induction and from the saved plan',t=>{
  const root=fixture(t),p=programs.find(p=>p.key==='physics_8'),data=add(p);
  data.sections=p.groups.filter(g=>!g.optional).map(g=>g.id);
  updateRoster(root,html,data);
  const {catalog,plan}=context(privateRoot(root),data.id);
  assert.equal(plan.programVersion,'physics_8-v2');
  assert.ok(catalog.ids.has('physics_8_induction_lenz'));
  assert.ok(!catalog.ids.has('physics_8_v1_5_1'));
  assert.deepEqual(new Set(plan.lessons.flatMap(l=>l.targetCompetencies)),catalog.ids);
});

import {snapshot,choices,selection} from './curriculum.mjs';

test('Choose skills, add a personal goal, share a tile across subjects, archive and restore together',t=>{
  const root=fixture(t),math=programs[0],data=add(math),id=data.id;
  const first=math.groups[0].items[0].id;
  const one={...data,sections:[math.groups[0].id],skills:[first],custom:['Объяснить рисунок']};
  for(const invalid of [{skills:['invented']},{links:[{from:'unknown',to:first}]},
      {custom:['<script>']},{custom:['Тест','тест']},{skills:[first,first]}]){
    assert.throws(()=>updateRoster(root,html,{...one,...invalid}));
  }
  updateRoster(root,html,one);
  const old=snapshot(privateRoot(root),id);
  assert.equal(old.groups.flatMap(g=>g.items).length,2);
  assert.ok(old.groups.at(-1).items[0].id.startsWith('personal_'));
  const child={...add(programs.at(-1)),owner:id};
  updateRoster(root,html,child);
  assert.throws(()=>updateRoster(root,html,{...child,id:'repeat_subject'}));
  const rendered=directory(root,html);
  assert.equal((rendered.match(/<article class="tile"/g)||[]).length,24);
  assert.match(rendered,/data-subject="Химия"/);
  assert.ok(rendered.includes('/'+child.id+'/site/index.html'));
  updateRoster(root,html,{action:'archive',id});
  assert.ok(!directory(root,html).includes(child.id));
  updateRoster(root,html,{action:'restore',id});
  assert.ok(directory(root,html).includes(child.id));
  const request={...add(programs[1]),action:'edit',id,revision:old.revision};
  updateRoster(root,html,request);
  assert.throws(()=>updateRoster(root,html,request),/изменилась/);
  const changed=snapshot(cabinetRoot(root,id),id);
  assert.equal(changed.profile.grade,6);
  assert.equal(changed.groups.length,programs[1].groups.length);
  const {files}=stageLesson({student:id,repository:root,pdf:page(),tex:Buffer.from('test'),
    form:{lessonDate:'2026-12-21',title:'Тест',skills:[{competencyId:changed.groups[0].items[0].id,relation:'practiced',basis:'Задание 1'}]},
    confirmation:{confirmed:true}});
  assert.ok(!files.some(f=>f.content.toString().includes('Объяснить рисунок')));
  updateRoster(root,html,{action:'discard',id,version:changed.profile.version});
  assert.equal(snapshot(cabinetRoot(root,id),id).revision,old.revision);
});

test('Published course transition reuses evidence IDs, preserves original plan and guards against stale changes',t=>{
  const root=fixture(t),math=programs[0],data=add(math),student=data.id;
  updateRoster(root,html,data);
  const first=math.groups[0].items[0].id;
  const input={student,repository:root,pdf:page(),tex:Buffer.from('test'),
    form:{lessonDate:'2026-12-20',title:'Тест',skills:[{competencyId:first,relation:'practiced',basis:'Задание 1'}]},
    confirmation:{confirmed:true}};
  const publish=({files})=>{
    for(const file of files){
      const target=path.join(root,file.path);
      fs.mkdirSync(path.dirname(target),{recursive:true});
      fs.writeFileSync(target,file.content);
    }
    execFileSync('git',['add','.'],{cwd:root});
    execFileSync('git',['-c','user.name=Teacher','-c','user.email=test@example.invalid','commit','-qm','Lesson'],{cwd:root});
  };
  publish(stageLesson(input));
  const old=snapshot(root,student),exam=programs.find(p=>p.key==='math_oge');
  const g=exam.groups[0],to=g.items[0].id;
  const change={action:'edit',id:student,revision:old.revision,key:exam.key,grade:9,
    sections:[g.id],skills:[to,g.items[1].id],links:[{from:first,to}]};
  updateRoster(root,html,change);
  const now=snapshot(cabinetRoot(root,student),student);
  assert.equal(now.groups[0].items[0].id,first);
  assert.equal(now.groups[0].items[0].title,g.items[0].title);
  assert.ok(now.groups.at(-1).history);
  assert.deepEqual(now.plan.lessons.slice(0,old.plan.lessons.length),old.plan.lessons);
  assert.equal(snapshot(root,student).revision,old.revision);
  input.form.lessonDate='2026-12-21';
  input.form.skills[0].competencyId=g.items[1].id;
  const next=stageLesson(input);
  assert.ok(next.summary.programChanged);
  assert.match(next.summary.maps,/2 covered/);
  assert.ok(!next.files.some(f=>f.path.includes('mastery')));
  publish(next);
  assert.equal(cabinetRoot(root,student),root);
  assert.equal(snapshot(root,student).revision,now.revision);
  input.form.lessonDate='2026-12-22';
  assert.ok(!stageLesson(input).summary.programChanged);
});

test('Different meanings of energy_01 do not transfer mastery automatically',()=>{
  const old={subject:'physics',groups:[{items:[{id:'energy_01',title:'Механическая энергия'}]}]};
  const p=choices(old).find(p=>p.key==='physics_ege');
  const g=p.groups.find(g=>g.items.some(i=>i.title==='Импульс тела и импульс силы'));
  const target=g.items.find(i=>i.title==='Импульс тела и импульс силы');
  assert.notEqual(target.id,'energy_01');
  const result=selection({key:p.key,grade:11,sections:[g.id],skills:[target.id]},old);
  assert.ok(!result.used.has('energy_01'));
});

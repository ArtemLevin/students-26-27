import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync,readFileSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readFolders} from '../folders.mjs';
import {serve} from '../dashboard.mjs';
import {checklistStructure} from '../registration.mjs';
import {worksheet} from '../prompt.mjs';

function setup(t){
  const root=mkdtempSync(join(tmpdir(),'haos-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const path=join(root,'sample','homework','2026-01-01');
  mkdirSync(path,{recursive:true});
  const input=JSON.parse(readFileSync(new URL('../../../contracts/homework-analytics-v1/fixtures/checklist-input.json',import.meta.url)));
  const rows=input.blocks.map(b=>({...b.tasks[0],practiceDate:b.practiceDate,status:'CORRECT',answerVerdict:'correct',solutionVerdict:'correct'}));
  const save=(value,name='review-input.json')=>writeFileSync(join(path,name),JSON.stringify(value));
  save(input,'checklist-input.json');
  return {root,path,input,rows,save,read:()=>readFolders(root)[0]};
}

test('private drafts, repeat numbers across days, refresh and no identity leak',async t=>{
  const {root,input,save,rows,read}=setup(t);
  input.plan.studentKey=input.plan.checklistId=input.teacherKey=input.timezone=input.blocks[0].tasks[0].obligation=null;
  save(input,'checklist-input.json');
  assert.deepEqual(read().items.map(i=>i.status),['UNKNOWN','UNKNOWN']);
  const {server,url}=await serve(()=>readFolders(root),true);
  t.after(()=>server.close());
  assert.match(await (await fetch(url)).text(),/folders.mjs/);
  const api=new URL('/overview',url);
  assert.equal((await fetch(api)).status,401);
  const get=async()=> (await fetch(api,{headers:{Authorization:'Bearer '+url.split('#')[1]}})).json();
  assert.deepEqual(await get(),[read()]);
  save({format:'haos-unbound-1',rows:[rows[1]]});
  const data=await get();
  assert.deepEqual(data[0].items.map(i=>i.status),['UNKNOWN','CORRECT']);
  assert.doesNotMatch(JSON.stringify(data),/itemId|studentKey|teacherKey/);
});

test('wrong text, duplicates and incompatible verdicts never produce partial grades',t=>{
  const {read,save,rows}=setup(t);
  for(const other of [rows[0],{...rows[1],statement:'wrong'},{...rows[1],status:'NOT_PRESENTED'},{...rows[1],solutionVerdict:'incorrect'}]){
    save({format:'haos-unbound-1',rows:[rows[0],other]});
    assert.ok(read().issue);
    assert.ok(read().items.every(i=>i.status==='UNKNOWN'));
  }
});
test('bound review uses same ids, owner and initial revision as registration',t=>{
  const {read,save,input}=setup(t);
  const sheet=worksheet(checklistStructure(input,1).snapshots.map(s=>({...s,studentKey:input.plan.studentKey,teacherKey:input.teacherKey})));
  save(sheet);
  assert.equal(read().review,true);
  sheet.rows[0].revision++;
  save(sheet);
  assert.ok(read().issue);
});
test('duplicate checklist IDs excluded, corrupt files isolated, links skipped',t=>{
  const {root,input,path}=setup(t);
  const other=join(root,'other','homework','2026-01-01');
  mkdirSync(other,{recursive:true});
  const file=join(other,'checklist-input.json');
  writeFileSync(file,JSON.stringify(input));
  assert.equal(readFolders(root).filter(w=>w.issue && !w.items.length).length,2);
  writeFileSync(file,'{');
  symlinkSync(path,join(root,'other','homework','alias'),'junction');
  const works=readFolders(root);
  assert.equal(works.length,2);
  assert.equal(works.flatMap(w=>w.items).length,2);
});

test('later attempts remain visible without changing the first result',t=>{
  const {path,save,read,rows}=setup(t);
  const review={format:'haos-unbound-1',rows};
  save(review);
  mkdirSync(join(path,'attempts'));
  save({...review,rows:rows.map(r=>({...r,status:'INCORRECT',answerVerdict:'incorrect',solutionVerdict:'incorrect'}))},'attempts/2.json');
  const work=read();
  assert.equal(work.items[0].status,'CORRECT');
  assert.equal(work.history[0][0].status,'INCORRECT');
  assert.equal(work.items.length,2);
});

test('lesson outcomes require the same student, date and one matching skill',t=>{
  const {root,read,save,input}=setup(t);
  const data=join(root,'sample','site','data');
  mkdirSync(join(data,'lessons'),{recursive:true});
  input.blocks[0].tasks[0].statement='Решите неравенство x > 2';
  save(input,'checklist-input.json');
  const item={id:'n',title:'Неравенства: решение'};
  const catalog={studentId:'sample',version:1,groups:[{items:[item,{...item,id:'m'}]}]};
  const lesson={studentId:'sample',version:1,date:'2026-01-01',outcomes:[
    {competencyId:'n',relation:'practiced',masteryClaim:'private'}]};
  const write=()=>{
    writeFileSync(join(data,'competency-catalog.json'),JSON.stringify(catalog));
    writeFileSync(join(data,'lessons','2026-01-01.lesson.json'),JSON.stringify(lesson));
    return read().items[0];
  };
  assert.deepEqual(write().competency,item);
  assert.equal(write().status,'UNKNOWN');
  assert.ok(!JSON.stringify(read()).includes('private'));
  catalog.studentId='other';
  assert.equal(write().competency,undefined);
  catalog.studentId='sample';
  lesson.date='2026-01-02';
  assert.equal(write().competency,undefined);
  lesson.date='2026-01-01';
  lesson.studentId='other';
  assert.equal(write().competency,undefined);
  lesson.studentId='sample';
  lesson.outcomes.push({competencyId:'m',relation:'touched'});
  assert.equal(write().competency,undefined);
});

test('a malformed third submission does not remove a valid second one',t=>{
  const {path,save,read,rows}=setup(t);
  const review={format:'haos-unbound-1',rows};
  save(review);
  mkdirSync(join(path,'attempts'));
  save(review,'attempts/2.json');
  save({format:'haos-unbound-1',rows:[]},'attempts/3.json');
  const w=read();
  assert.ok(w.issue);
  assert.equal(w.history.length,1);
  assert.equal(w.history[0][0].status,'CORRECT');
});

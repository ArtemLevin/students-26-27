import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const site=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const lab=fs.readFileSync(path.join(site,'28.11.26-lab.html'),'utf8');
const lesson=fs.readFileSync(path.join(site,'28.11.26.html'),'utf8');
const sandbox={};
vm.runInNewContext(lab.match(/<script id="statics-model">([\s\S]*?)<\/script>/)[1],sandbox);
const model=sandbox.StaticsModel;
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,`${actual} != ${expected}`);

test('Statics: perpendicular shoulder, sign and zero moment agree with source cases',()=>{
  const incline=model.arm({force:1,radius:.3,angle:60});
  close(incline.shoulder,.15);close(incline.moment,-.15);
  const task=model.arm({force:12,radius:.5,angle:Math.acos(.6)*180/Math.PI});
  close(task.shoulder,.3);close(task.moment,-3.6);
  assert.equal(model.arm({force:40,radius:.5,angle:90}).moment,0);
  close(model.arm({force:12,radius:.5,angle:0}).moment,-6);
  close(model.arm({force:0,radius:.5,angle:60}).moment,0);
});

test('Statics: opposing moments balance, and balancing remains exact at parameter limits',()=>{
  close(model.lever({force1:3,arm1:.1,force2:1,arm2:.3}).total,0);
  for(const arm1 of [.05,.17,.6])for(const arm2 of [.05,.23,.6]){
    const state={force1:40,arm1,force2:0,arm2};
    const balanced=model.lever({...state,force2:model.lever(state).balanceForce});
    close(balanced.total,0);
  }
  const state={force1:36,arm1:.2,force2:12,arm2:.6};
  close(model.lever(state).total,0);
  assert.ok(model.lever({...state,force2:0}).total>0);
  assert.ok(model.lever({...state,force1:0}).total<0);
  assert.equal(model.lever({...state,arm2:0}).balanceForce,null);
});

test('Statics: cable tensions reproduce the worked example and tasks 9–10',()=>{
  for(const [mass,length,center,left,right] of [[20,4,1,150,50],[18,3,1.5,90,90],[40,5,1.5,280,120]]){
    const r=model.beam({mass,length,center});
    close(r.tension1,left);close(r.tension2,right);close(r.totalForce,0);close(r.totalMoment,0);
  }
  for(const mass of [1,18,40])for(const length of [1,3,5])for(const fraction of [.01,.25,.5,.99]){
    const r=model.beam({mass,length,center:length*fraction});
    close(r.totalForce,0);close(r.totalMoment,0);
    assert.ok(r.tension1>=0&&r.tension2>=0);
    if(fraction<.5)assert.ok(r.tension1>r.tension2);
  }
  assert.throws(()=>model.beam({mass:20,length:0,center:0}),/geometry/);
});

test('Statics: all ten original tasks, local materials and deep links exist',()=>{
  assert.equal((lesson.match(/class="task" id="task-\d+"/g)||[]).length,10);
  for(const text of [lesson,lab]){
    const ids=[...text.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(new Set(ids).size,ids.length,'IDs must be unique');
    assert.doesNotMatch(text,/@\{|TODO|lorem ipsum|javascript:/i);
    assert.doesNotMatch(text,/<(?:script|link)\b[^>]*(?:src|href)="https?:/i);
    for(const [,ref] of text.matchAll(/\b(?:href|src)="([^"]+)"/g)){
      if(ref.startsWith('data:'))continue;
      const [fileAndQuery,fragment]=ref.split('#');
      const filename=fileAndQuery.split('?')[0];
      const destination=filename?path.resolve(site,filename):null;
      if(destination)assert.ok(fs.existsSync(destination),`Missing material ${ref}`);
      if(fragment){
        const target=destination?fs.readFileSync(destination,'utf8'):text;
        assert.ok(target.includes(`id="${fragment}"`),`Missing anchor ${ref}`);
      }
    }
  }
  for(const mode of ['arm','lever','beam'])assert.ok(lesson.includes(`28.11.26-lab.html?mode=${mode}`));
  for(const id of ['arm','torque','lever','beam','practice'])assert.ok(lesson.includes(`id="${id}"`));
});

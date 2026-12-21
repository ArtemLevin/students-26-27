import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {github,repo,afterMerge,checkAndMerge,openPull} from './github.mjs';
import {publisher,validatePublic} from './publication.mjs';
import {page} from './test-pdf.mjs';
import {startTeacher} from './server.mjs';

const base=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const head='b'.repeat(40), tree='c'.repeat(40), merge='d'.repeat(40);
const branch='teacher-pdf/filipp_luzianin/2099-12-20-test';
const rules=[
  ['student-dashboard-tests','Verify the affected student cabinet','merge gate'],
  ['lesson-publication-qa','Lesson contract and browser fixtures'],
  ['mathml-layout-regression','MathML scope gate']
];

// A deterministic GitHub boundary. The HTTP server, Git copy, PDF, maps and transaction are real.
function remote() {
  const calls=[],blobs=[];
  const data={base,branch,checks:'success',deploy:'success',open:[],head,created:false,merged:false};
  const source={full_name:repo};
  const pull=()=>({number:77,state:'open',merged:data.merged,merge_commit_sha:data.merged?merge:null,
    mergeable:true,mergeable_state:'clean',head:{repo:source,ref:data.branch,sha:data.head},
    base:{ref:'main',repo:source,sha:base}});
  async function api(route,method='GET',body) {
    calls.push({route,method,body});
    if (route==='git/ref/heads/main') return {object:{sha:data.base}};
    if (route.startsWith('pulls?')) return data.created?[pull()]:data.open;
    if (route.startsWith('pulls/99/files')) return [{filename:'students/filipp_luzianin/site/index.html'}];
    if (route==='git/commits/'+base) return {tree:{sha:base}};
    if (route==='git/commits/'+head) return {tree:{sha:data.tree||tree},parents:[{sha:base}]};
    if (route==='git/blobs') {blobs.push(Buffer.from(body.content,'base64'));return {sha:'f'.repeat(40)};}
    if (route==='git/trees') return {sha:tree};
    if (route.startsWith('git/ref/heads/teacher-pdf/')) return data.ref?{object:{sha:head}}:null;
    if (route==='git/commits') {assert.deepEqual(body.parents,[base]);return {sha:head};}
    if (route==='git/refs') {data.ref=true;data.branch=body.ref.slice(11);return {};}
    if (route==='pulls') {assert.equal(body.head,data.branch);data.created=true;return pull();}
    if (route==='pulls/77') return pull();
    if (route.startsWith('actions/runs?')) {
      const runs=rules.map(([name],i)=>({id:i+1,path:'.github/workflows/'+name+'.yml',
        head_sha:head,head_branch:data.branch,status:'completed',conclusion:data.checks}));
      if (data.missing) runs.pop();
      return {total_count:runs.length,workflow_runs:runs};
    }
    const job=route.match(/^actions\/runs\/(\d)\/jobs\?/);
    if (job) {
      const names=data.bootstrap&&job[1]==='1'?['student platform v2 contract','LEVIN / ATLAS contract','merge gate']:rules[+job[1]-1].slice(1);
      const jobs=names.map(name=>({name,head_sha:head,conclusion:data.skipped?'skipped':'success'}));
      return {jobs,total_count:jobs.length};
    }
    if (route==='pulls/77/merge') {
      assert.equal(method,'PUT');
      assert.deepEqual(body,{sha:head,merge_method:'squash'});
      data.merged=true;
      return {merged:true,sha:merge};
    }
    if (route.startsWith('actions/workflows/')) return {workflow_runs:[
      {head_sha:merge,head_branch:'main',event:'push',status:'completed',conclusion:'success',id:9}]};
    if (route==='actions/runs/9/jobs') return {jobs:[{name:'deploy to VPS',conclusion:data.deploy}]};
    throw Error('Unexpected request '+route);
  }
  return {api,data,calls,blobs};
}

function memory() {
  let value;
  return {save:job=>{value=structuredClone(job);},load:()=>structuredClone(value)};
}
const job={head,baseSha:base,branch,number:77};
const student='filipp_luzianin';
const input={student,tex:Buffer.from('\\begin{document}Exercise 1\\end{document}'),pdf:page(),
  confirmation:{confirmed:true},form:{lessonDate:'2099-12-20',title:'Путь и перемещение',
    skills:[{competencyId:'phy9-kin-01-03',relation:'practiced',basis:'Задание 1'}]}};
async function done(pub) {
  for (let i=0;i<100 && pub.snapshot().active;i++) await delay(10);
  return pub.snapshot();
}

test('HTTP preview, confirmation, PR, pinned merge, separate delivery and HAOS status',async t=>{
  const {api,calls,blobs,data}=remote(),store=memory();
  const pub=publisher(process.cwd(),api,{store,tries:1});
  const app=await startTeacher(process.cwd(),pub);
  t.after(()=>app.close());
  const first=await fetch(app.url,{redirect:'manual'});
  const origin=new URL(app.url).origin,cookie=first.headers.get('set-cookie').split(';')[0];
  const html=await (await fetch(origin+'/teacher/',{headers:{cookie}})).text();
  const token=html.match(/name="atlas-session" content="(\w+)"/)[1];
  const post=(path,body,json=false)=>fetch(origin+'/teacher/api/'+path,{method:'POST',
    headers:{origin,cookie,'X-Atlas-Session':token,...(json?{'Content-Type':'application/json'}:{})},
    body:json?JSON.stringify(body):body});
  const form=new FormData();
  form.set('student',student);
  form.set('pdf',new File([input.pdf],'a.pdf'));
  form.set('tex',new File([input.tex],'a.tex'));
  form.set('form',JSON.stringify(input.form));
  form.set('confirmed','true');
  const preview=await (await post('preview',form)).json();
  assert.ok(preview.canPublish,JSON.stringify(preview));
  const {id}=preview;
  assert.equal((await post('publish',{id,confirmed:false},true)).status,400);
  assert.equal((await post('publish',{id:'1'.repeat(64),confirmed:true},true)).status,409);
  assert.ok(calls.every(c=>c.method==='GET'));
  assert.equal((await post('publish',{id,confirmed:true},true)).status,202);
  const result=await done(pub);
  assert.equal(result.state,'merged',result.message);
  assert.equal(result.delivery,'success');
  assert.equal(result.haos,'success');
  assert.ok(data.merged);
  assert.deepEqual(blobs[0],input.pdf);
  assert.deepEqual(blobs[1],input.tex);
  assert.ok(!JSON.stringify(store.load()).includes('Exercise 1'));
  assert.equal((await post('publish',{id,confirmed:true},true)).status,202);
  assert.equal(calls.filter(c=>c.method==='PUT').length,1);
});

for (const patch of [{checks:'failure'},{head:merge},{base:merge},{skipped:true},{branch:'other'}]) {
  test('merge blocked on '+JSON.stringify(patch),async()=>{
    const {api,data}=remote();
    Object.assign(data,patch);
    await assert.rejects(checkAndMerge(api,job));
    assert.equal(data.merged,false);
  });
}

test('missing workflow waits, skipped deployment is never reported as delivered',async()=>{
  const {api,data}=remote();
  data.missing=true;
  assert.equal(await checkAndMerge(api,job),null);
  data.deploy='skipped';
  assert.equal(await afterMerge(api,merge,'deploy-student-static'),'skipped');
});

test('restart resumes the exact PR after checks recover, without uploading again',async()=>{
  const {api,data,calls}=remote(),store=memory();
  data.checks='failure';
  const pub=publisher(process.cwd(),api,{store,tries:1});
  const {id}=await pub.preview(input);
  pub.publish(id,true);
  pub.publish(id,true);
  assert.equal((await done(pub)).state,'paused');
  data.checks='success';
  const restarted=publisher(process.cwd(),api,{store,tries:1});
  restarted.resume(id);
  assert.equal((await done(restarted)).merge,merge);
  assert.equal(calls.filter(c=>c.route==='pulls').length,1);
});

test('conflicting PR and changed remote branch block writes and merge',async()=>{
  const {api,data,calls}=remote();
  const files=[{path:'students/filipp_luzianin/site/index.html',content:Buffer.from('x')}];
  data.open=[{number:99,head:{ref:'other'}}];
  await assert.rejects(openPull(api,{...job},files,()=>{}),/99/);
  assert.ok(calls.every(c=>c.method==='GET'));
  data.open=[];
  data.ref=true;
  data.tree=merge;
  await assert.rejects(openPull(api,{...job},files,()=>{}),/ветка/);
  assert.equal(data.created,false);
});

test('private or invalid TeX cannot trigger upload',async()=>{
  for (const extra of ['% teacherPrivateNote','% HAOS-BEGIN','% private-review']) {
    await assert.rejects(validatePublic(Buffer.from(input.tex.toString()+'\n'+extra),'2099-12-20'));
  }
});

test('transport only calls the fixed repository, refuses redirects and masks remote errors',async()=>{
  const api=github('test-only',async(url,options)=>{
    assert.equal(url,'https://api.github.com/repos/'+repo+'/git/ref/heads/main');
    assert.equal(options.redirect,'error');
    return new Response('private response',{status:403});
  });
  await assert.rejects(api('git/ref/heads/main'),e=>e.message.includes('403')&&!e.message.includes('private'));
});

test('First publication needs full platform and design checks before merge',async()=>{
  const {api,data}=remote();
  await assert.rejects(checkAndMerge(api,{...job,newCabinet:true}));
  assert.equal(data.merged,false);
  data.bootstrap=true;
  assert.equal(await checkAndMerge(api,{...job,newCabinet:true}),merge);
});

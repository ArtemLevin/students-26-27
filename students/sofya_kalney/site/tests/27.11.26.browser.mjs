import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const site='/students/sofya_kalney/site/';
const lesson=fs.readFileSync(path.join(root,site,'27.11.26.html'),'utf8');
assert.equal((lesson.match(/class="task"/g)||[]).length,10);
for(const source of ['27.11.26.html','27.11.26-lab.html']){
 const text=fs.readFileSync(path.join(root,site,source),'utf8');
 assert.doesNotMatch(text,/<(?:script|link)\b[^>]*(?:src|href)=["']https?:/i);
 const ids=[...text.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
 assert.equal(new Set(ids).size,ids.length,source+': duplicate IDs');
}
const chrome=['chromium','google-chrome','google-chrome-stable','chromium-browser'].map(x=>spawnSync('which',[x],{encoding:'utf8'})).filter(x=>x.status===0).map(x=>x.stdout.trim()).find(x=>spawnSync(x,['--version'],{encoding:'utf8'}).status===0);
assert.ok(chrome,'Chromium required; browser QA may not silently skip');
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
 res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.css':'text/css','.png':'image/png','.pdf':'application/pdf'})[path.extname(file)]||'application/octet-stream');
 fs.createReadStream(file).pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'sofya-20261127-'));
const artifactDir=process.env.SOFYA_REVIEW_ARTIFACTS||path.join(os.tmpdir(),'sofya-20261127-review');
fs.mkdirSync(artifactDir,{recursive:true});
const cp=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+profile],{stdio:'ignore'});
const pause=ms=>new Promise(r=>setTimeout(r,ms));let ws,seq=0;
const pending=new Map(),errors=[],bad=[];
try{
 let port;
 for(let i=0;i<150;i++){const p=path.join(profile,'DevToolsActivePort');if(fs.existsSync(p)){port=Number(fs.readFileSync(p,'utf8').split('\n')[0]);break}assert.equal(cp.exitCode,null,'Chromium exited');await pause(100)}
 assert.ok(port,'DevTools port');
 const targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 ws.onmessage=ev=>{const m=JSON.parse(ev.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(m.params.args);if(m.method==='Network.responseReceived'&&m.params.response.status>=400)bad.push(m.params.response.url)};
 const call=(method,params={})=>new Promise((r,j)=>{const id=++seq;pending.set(id,m=>m.error?j(Error(m.error.message)):r(m.result));ws.send(JSON.stringify({id,method,params}))});
 const run=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value};
 for(const method of ['Runtime.enable','Page.enable','Network.enable'])await call(method);
 const waitFor=async expression=>{for(let i=0;i<80;i++){if(await run(expression))return;await pause(30)}throw Error('Timed out: '+expression)};
 const assertQuiet=()=>{assert.deepEqual(errors,[],'JS errors');assert.deepEqual(bad,[],'HTTP errors')};
 async function navigate(page,width=1440,dark=false){
  errors.length=bad.length=0;
  await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});
  const url=origin+site+page;await call('Page.navigate',{url});
  await waitFor(`location.href===${JSON.stringify(url)}&&document.readyState==='complete'`);
  await run(`document.documentElement.dataset.theme=${JSON.stringify(dark?'dark':'light')}`);
  if(page.includes('-lab'))await waitFor(`document.querySelector('#readout math')!==null`);
 }
 async function layout(){
  const a=await run(`({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,missing:[...document.querySelectorAll('input')].filter(e=>!e.labels?.length&&!e.getAttribute('aria-label')).length,buttons:[...document.querySelectorAll('button')].filter(e=>!e.textContent.trim()&&!e.getAttribute('aria-label')&&!e.querySelector('img[alt]')).length,images:[...document.images].filter(e=>!e.alt).length})`);
  assert.ok(a.scroll<=a.width+1,JSON.stringify(a));assert.equal(a.missing,0);assert.equal(a.buttons,0);assert.equal(a.images,0);assertQuiet();
 }
 for(const page of ['27.11.26.html','27.11.26-lab.html'])for(const width of [320,390,768,900,1024,1440])for(const dark of [false,true]){
  await navigate(page,width,dark);await layout();
  if(width===390||width===1440){const shot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(artifactDir,page+'-'+width+'-'+(dark?'dark':'light')+'.png'),Buffer.from(shot.data,'base64'))}
 }
 await navigate('27.11.26.html');
 const click=sel=>run(`document.querySelector(${JSON.stringify(sel)}).click()`);
 const input=(id,v)=>run(`(()=>{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(String(v))};e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 await click('[data-stepper="diameter"] [data-step="next"]');
 assert.match(await run(`document.querySelector('[data-stepper="diameter"] .step-state').textContent`),/Шаг 2/);
 await click('[data-stepper="diameter"] [data-step="all"]');assert.equal(await run(`document.querySelectorAll('[data-stepper="diameter"] li:not([hidden])').length`),4);
 await click('[data-stepper="diameter"] [data-step="reset"]');assert.match(await run(`document.querySelector('[data-stepper="diameter"] .step-state').textContent`),/Шаг 1/);
 await click('[data-task="1"]');await navigate('27.11.26.html');assert.equal(await run(`document.querySelector('#taskProgress').value`),1);await click('#resetTasks');
 for(const [v,expected] of [['',false],['50',false],['55',true]]){await input('q1',v);await run(`document.querySelector('.quiz').requestSubmit()`);assert.equal(await run(`document.querySelector('#q1-feedback').dataset.correct`),String(expected))}
 await click('.quiz button[type="reset"]');assert.equal(await run(`document.querySelector('#q1-feedback').textContent`),'');
 await click('#posterOpen');assert.equal(await run(`document.querySelector('#posterDialog').open`),true);
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 assert.equal(await run(`document.querySelector('#posterDialog').open`),false);assert.equal(await run('document.activeElement.id'),'posterOpen');
 await call('Emulation.setEmulatedMedia',{media:'print'});await run(`dispatchEvent(new Event('beforeprint'))`);
 assert.equal(await run(`document.querySelectorAll('details:not([open])').length`),0);
 assert.equal(await run(`[...document.querySelectorAll('.step-list>li')].every(e=>getComputedStyle(e).display!=='none')`),true);
 await run(`dispatchEvent(new Event('afterprint'))`);await call('Emulation.setEmulatedMedia',{media:''});
 for(const zoom of [1,1.25,1.5,2]){await run(`document.documentElement.style.zoom=${zoom}`);await layout()}await run(`document.documentElement.style.zoom=''`);
 const readValue=name=>run(`Number(document.querySelector('[data-value="${name}"] mn').textContent.replace(/\\s/g,'').replace(',','.'))`);
 async function geometry(){
  const g=await run(`(()=>{const q=n=>{const e=document.querySelector('[data-point="'+n+'"]');return [+e.getAttribute('cx'),+e.getAttribute('cy')]};const c=document.querySelector('#model circle.circle');return {r:+c.getAttribute('r'),o:q('O'),a:q('A'),b:q('B'),m:document.querySelector('[data-point="M"]')?q('M'):null}})()`);
  const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);for(const p of [g.a,g.b])assert.ok(Math.abs(dist(p,g.o)-g.r)<1e-6,'endpoints on circle');
  if(g.m)for(const p of [g.a,g.b])assert.ok(Math.abs((g.o[0]-p[0])*(g.m[0]-p[0])+(g.o[1]-p[1])*(g.m[1]-p[1]))<1e-6,'tangent perpendicular to radius');assertQuiet();
 }
 await navigate('27.11.26-lab.html#tangents');
 assert.equal(await readValue('OH'),4);assert.equal(await readValue('MH'),12);await geometry();
 await click('[data-preset="practice10"]');assert.equal(await readValue('OH'),9);assert.equal(await readValue('MH'),16);assert.equal(await run(`document.querySelector('[data-value="ratio"]').textContent`),'MH:HO=16:9');await geometry();
 for(const [r,d] of [[2,3],[15,16],[2,60],[15,60]]){await input('radius',r);await input('distance',d);await geometry();assert.ok(Math.abs((await readValue('OH'))-r*r/d)<=.00051)}
 await click('#labels');assert.equal(await run(`document.querySelectorAll('#model text').length`),0);await click('#reset');
 for(const [preset,R,r,AB] of [['ring7',15,9,24],['ring8',13,5,24]]){
  await click('.mode-links a[href="#ring"]');await waitFor(`document.querySelector('#modelTitle').textContent==='Концентрические окружности'`);await click('[data-preset="'+preset+'"]');assert.equal(await readValue('R'),R);assert.equal(await readValue('r'),r);assert.equal(await readValue('AB'),AB);await geometry();
 }
 await click('#reset');assert.equal(await readValue('R'),20);assert.equal(await readValue('AB'),32);
 await click('.mode-links a[href="#diameter"]');await waitFor(`document.querySelector('#diameterControls').hidden===false`);
 for(const ac of [4,20,30]){await input('hypotenuse',ac);assert.equal(await readValue('BQ'),ac/2);await geometry();const equal=await run(`(()=>{const p=n=>{const e=document.querySelector('[data-point="'+n+'"]');return [+e.getAttribute('cx'),+e.getAttribute('cy')]},[a,q,c]=['A','Q','C'].map(p);return Math.hypot(a[0]-q[0],a[1]-q[1])-Math.hypot(c[0]-q[0],c[1]-q[1])})()`);assert.ok(Math.abs(equal)<1e-6,'Q remains midpoint')}
 const injection=await call('Page.addScriptToEvaluateOnNewDocument',{source:`Object.defineProperty(Storage.prototype,'getItem',{value(){throw Error('storage unavailable')}});Object.defineProperty(Storage.prototype,'setItem',{value(){throw Error('storage unavailable')}});`});
 for(const page of ['27.11.26.html','27.11.26-lab.html']){await navigate(page,390);await click('#theme');await layout()}
 await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:injection.identifier});
 console.log('PASS: source integrity; 320–1440 light/dark; geometry invariants; source answers; presets; stepper; quiz; persistence; blocked storage; dialog focus; print; 100–200% page scale; accessible controls.');
 console.log('Internal screenshots: '+artifactDir);
}finally{
 ws?.close();cp.kill('SIGKILL');await new Promise(r=>server.close(r));
 try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:150})}catch{}
}

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const site='/students/sofya_kalney/site/';
const lesson=fs.readFileSync(path.join(root,site,'29.11.26.html'),'utf8');
assert.equal((lesson.match(/<summary>Ответ<\/summary>/g)||[]).length,10);
for(const source of ['29.11.26.html','29.11.26-lab.html']){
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
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'sofya-20261129-'));
const artifactDir=process.env.SOFYA_REVIEW_ARTIFACTS||path.join(os.tmpdir(),'sofya-20261129-review');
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
  if(page.includes('-lab'))await waitFor(`document.querySelector('#formula math')!==null`);
 }
 async function layout(){
  const a=await run(`({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,missing:[...document.querySelectorAll('input')].filter(e=>!e.labels?.length&&!e.getAttribute('aria-label')).length,buttons:[...document.querySelectorAll('button')].filter(e=>!e.textContent.trim()&&!e.getAttribute('aria-label')&&!e.querySelector('img[alt]')).length,images:[...document.images].filter(e=>!e.alt).length})`);
  assert.ok(a.scroll<=a.width+1,JSON.stringify(a));assert.equal(a.missing,0);assert.equal(a.buttons,0);assert.equal(a.images,0);assertQuiet();
 }

 for(const page of ['29.11.26.html','29.11.26-lab.html','29.11.26-lab.html#bounded'])for(const width of [320,375,390,768,1024,1366,1440,1920])for(const dark of [false,true]){
  await navigate(page,width,dark);await layout();
  if(width===390||width===1440){const shot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(artifactDir,page.replace('#','-')+'-'+width+'-'+(dark?'dark':'light')+'.png'),Buffer.from(shot.data,'base64'))}
 }
 const click=sel=>run('document.querySelector('+JSON.stringify(sel)+').click()');
 await navigate('29.11.26.html');await click('#reset-check');await click('[data-check="0"]');
 assert.equal(await run("document.querySelector('#progress').value"),1);
 await navigate('29.11.26.html');assert.equal(await run("document.querySelector('#progress').value"),1);await click('#reset-check');
 await click('.tasks details summary');assert.equal(await run("document.querySelector('.tasks details').open"),true);
 await click('#poster-open');assert.equal(await run("document.querySelector('#poster-dialog').open"),true);
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await waitFor("!document.querySelector('#poster-dialog').open");assert.equal(await run('document.activeElement.id'),'poster-open');
 await run("dispatchEvent(new Event('beforeprint'))");assert.equal(await run("document.querySelectorAll('details:not([open])').length"),0);await run("dispatchEvent(new Event('afterprint'))");
 await navigate('29.11.26-lab.html#rays');
 assert.match(await run("document.querySelector('#result').textContent"),/^Подходит/);
 for(const [mode,points] of [['rays',[[-5,true],[-2,false],[-1.5,true],[-1,false],[0,false],[1,true]]],['bounded',[[-5,false],[-2,true],[-1,false],[0,false],[.5,true],[1,false],[2,false],[3,true],[4,false]]]]){
  await navigate('29.11.26-lab.html#'+mode);
  for(const [v,ok] of points){
   await run('(()=>{const e=document.getElementById("x");e.value='+JSON.stringify(String(v))+';e.dispatchEvent(new Event("input",{bubbles:true}))})()');
   const actual=await run("document.querySelector('#result').textContent");
   assert.equal(actual.startsWith('Подходит'),ok,mode+' '+v+' '+actual);assertQuiet();
  }
  for(const label of ['α','β']){
   await run('Array.from(document.querySelectorAll("#examples button")).find(b=>b.textContent==='+JSON.stringify(label)+').click()');
   assert.match(await run("document.querySelector('#result').textContent"),/^Не подходит/);assertQuiet();
  }
 }
 await click('#reset');assert.match(await run("document.querySelector('#xval').textContent"),/0,5/);
 await click('#right');assert.match(await run("document.querySelector('#xval').textContent"),/0,55/);
 await click('#left');assert.match(await run("document.querySelector('#xval').textContent"),/0,5/);
 await click('#rays');await waitFor("location.hash==='#rays'&&document.getElementById('rays').getAttribute('aria-pressed')==='true'");assert.match(await run("document.querySelector('#xval').textContent"),/-1,5|−1,5/);
 assertQuiet();
 const injection=await call('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(Storage.prototype,'getItem',{value(){throw Error('storage unavailable')}});Object.defineProperty(Storage.prototype,'setItem',{value(){throw Error('storage unavailable')}});"});
 for(const page of ['29.11.26.html','29.11.26-lab.html']){await navigate(page,390);await click('#theme');await layout()}
 await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:injection.identifier});
 console.log('PASS: responsive layout, light/dark, strict boundaries, inverse substitution, check persistence, dialog focus, printing, storage fallback.');
}finally{
 ws?.close();cp.kill('SIGKILL');await new Promise(r=>server.close(r));
 try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:150})}catch{}
}

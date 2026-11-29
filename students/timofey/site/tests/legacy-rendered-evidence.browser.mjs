// Legacy rendered lessons must resolve reviewed static evidence IDs to visible teaching articles.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const chrome=['google-chrome','google-chrome-stable','chromium','chromium-browser'].map(name=>spawnSync('which',[name],{encoding:'utf8'})).find(r=>r.status===0)?.stdout.trim();
assert.ok(chrome,'Chromium is required for coverage release QA');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
  fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 }catch{res.writeHead(500);res.end();}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port;
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'timofey-rendered-evidence-'));
const chromeProcess=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile],{stdio:'ignore'});
const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
let socket,seq=0;const pending=new Map(),failures=[];
try{
 let port=0;
 for(let i=0;i<300;i++){
  const file=path.join(profile,'DevToolsActivePort');
  if(fs.existsSync(file)){port=Number(fs.readFileSync(file,'utf8').split('\n')[0]);break;}
  if(chromeProcess.exitCode!==null)throw Error('Chromium exited before initialization');
  await pause(100);
 }
 assert.ok(port,'No Chrome DevTools port');
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 socket=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((ok,no)=>{socket.onopen=ok;socket.onerror=no});
 socket.onmessage=event=>{const m=JSON.parse(event.data);if(m.id&&pending.has(m.id)){const f=pending.get(m.id);pending.delete(m.id);f(m);}};
 const call=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},15000);
  pending.set(id,m=>{clearTimeout(timer);m.error?reject(Error(m.error.message)):resolve(m.result);});
  socket.send(JSON.stringify({id,method,params}));
 });
 const run=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 async function until(expression){
  for(let i=0;i<200;i++){try{const value=await run(expression);if(value)return value;}catch{}await pause(75);}
  throw Error('Timed out waiting for '+expression);
 }
 await call('Runtime.enable');await call('Page.enable');await call('Network.enable');
 // The module is local; remote images/fonts/services must not delay the release gate.
 await call('Network.setBlockedURLs',{urls:['https://*']});


 const dates=['20-05-26','27-05-26','30-05-26','02-06-26','05-06-26','09-06-26','14-06-26','20-06-26','25-06-26','27-06-26'];
 let checked=0;
 for(const date of dates){
  const relative='students/timofey/site/lessons/'+date+'.html';
  const markup=fs.readFileSync(path.join(root,relative),'utf8');
  const markers=[...markup.matchAll(/<span hidden id="([^"]+)" data-evidence-heading="([^"]+)"><\/span>/g)].map(m=>({id:m[1],heading:m[2]}));
  assert.ok(markers.length>=4,date);
  assert.equal(new Set(markers.map(m=>m.id)).size,markers.length,date);
  const url=origin+'/'+relative;
  await call('Page.navigate',{url:'about:blank'});
  await until('location.href==="about:blank"');
  const first=markers[0];
  const direct=url+'#'+first.id;
  await call('Page.navigate',{url:direct});
  await until('location.href==='+JSON.stringify(direct)+' && document.readyState!=="loading"');
  for(const marker of markers){
   const expr='(()=>{const m='+JSON.stringify(marker)+';const e=document.getElementById(m.id);return !!e&&e.matches("article.lesson-panel")&&e.querySelector(":scope > h2")?.textContent===m.heading&&e.getClientRects().length>0&&document.querySelectorAll("[id="+JSON.stringify(m.id)+"]").length===1})()';
   await until(expr);
   await run('location.hash='+JSON.stringify(marker.id));
   await until('(()=>{const e=document.getElementById('+JSON.stringify(marker.id)+');if(!e)return false;const r=e.getBoundingClientRect();return r.top>=-2&&r.top<innerHeight})()');
   checked++;
  }
  await run('location.hash="unknown-evidence"');
  await until('location.hash==="#unknown-evidence"');
  assert.equal(await run('document.querySelectorAll(".lesson-main > article[id^=evidence-]").length'),markers.length,date);
  console.log('PASS rendered anchors',date,markers.length);
 }
 assert.equal(checked,49);
 console.log('PASS: all 49 rendered evidence anchors');
}finally{
 socket?.close();chromeProcess.kill('SIGTERM');server.closeAllConnections();await new Promise(ok=>server.close(ok));
 for(let i=0;i<50&&chromeProcess.exitCode===null&&chromeProcess.signalCode===null;i++)await pause(100);
 fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}

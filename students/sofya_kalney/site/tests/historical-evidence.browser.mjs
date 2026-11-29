// Sofya historical lesson links open the exact reviewed tab.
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
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'sofya-evidence-'));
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
 socket.onmessage=event=>{const m=JSON.parse(event.data);if(m.method==='Runtime.exceptionThrown'){failures.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);}if(m.id&&pending.has(m.id)){const f=pending.get(m.id);pending.delete(m.id);f(m);}};
 const call=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},15000);
  pending.set(id,m=>{clearTimeout(timer);m.error?reject(Error(m.error.message)):resolve(m.result);});
  socket.send(JSON.stringify({id,method,params}));
 });
 const run=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 async function until(expression){
  for(let i=0;i<200;i++){try{const value=await run(expression);if(value)return value;}catch{}await pause(75);}
  console.error('EVIDENCE_DIAGNOSTIC',JSON.stringify(await run('({url:location.href,title:document.title,body:document.body?.innerText.slice(0,600),panels:[...document.querySelectorAll("[id^=panel-]")].map(e=>({id:e.id,tag:e.tagName,hidden:e.hidden,visible:e.getClientRects().length})),parts:window.__NIKOL_PAGE_PARTS?.length})')),'exceptions',JSON.stringify(failures.slice(-10)));
  throw Error('Timed out waiting for '+expression);
 }
 await call('Runtime.enable');await call('Page.enable');await call('Network.enable');
 // The module is local; remote images/fonts/services must not delay the release gate.
 await call('Network.setBlockedURLs',{urls:['https://*']});



 const selections={"09-07-26":["evidence-avg","evidence-trains","evidence-work"],"13-07-26":["models","basics"],"16-07-26":["build","position"],"29.07.26":["panel-lines","panel-root","panel-intervals"],"31.07.26":["theory"],"07.08.26":["graph","module","fraction","parameter"],"12.08.26":["equations","inequalities","systems","text","graphs"],"14.08.26":["base","range","multi","rational"],"19.08.26":["theory","examples"],"21.08.26":["theory","right","apollonius","area"],"28.08.26":["theory","areas","mediantriangle","combined","example"]};
 let checked=0;
 for(const [date,ids] of Object.entries(selections)){
   const url=origin+'/students/sofya_kalney/site/'+date+'.html';
   const verify=id=>date==='09-07-26'?'(()=>{const e=document.getElementById('+JSON.stringify(id)+');const h=document.querySelector("#topicContent h2");return !!e&&!!h&&h.textContent.trim()==='+JSON.stringify(({'evidence-avg':'Средняя скорость','evidence-trains':'Протяжённые объекты','evidence-overtake':'Догон и перегон','evidence-work':'Производительность'})[id])+'})()':'(()=>{const e=document.getElementById('+JSON.stringify(id)+');return !!e&&!e.hidden&&e.getClientRects().length>0&&document.querySelectorAll('+JSON.stringify('[id="'+id+'"]')+').length===1})()';
   for(const id of ids){
     await call('Page.navigate',{url:'about:blank'});
     await until('location.href==="about:blank"');
     await call('Page.navigate',{url:url+'#'+id});
     await until('document.readyState!=="loading"&&location.href==='+JSON.stringify(url+'#'+id));
     await until(verify(id));
     checked++;
   }
   for(const id of [...ids].reverse()){
     await run('location.hash='+JSON.stringify(id));
     await until(verify(id));
   }
   const active=ids[0];
   await run('location.hash='+JSON.stringify(active));
   await until(verify(active));
   await run('location.hash="unknown-evidence"');
   await until('location.hash==="#unknown-evidence"');
   await until(verify(active));
   console.log('PASS Sofya evidence tabs',date,ids.length);
 }
 assert.equal(checked,35);
 console.log('PASS: all 35 Sofya evidence tabs');
}finally{
 socket?.close();chromeProcess.kill('SIGTERM');server.closeAllConnections();await new Promise(ok=>server.close(ok));
 for(let i=0;i<50&&chromeProcess.exitCode===null&&chromeProcess.signalCode===null;i++)await pause(100);
 fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}

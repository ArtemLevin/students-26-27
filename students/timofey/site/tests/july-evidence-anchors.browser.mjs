// Direct and same-page Heatmap evidence links must expose the referenced explanation.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {stopBrowserChild,removeBrowserProfile} from '../../../../scripts/ci/chromium-cleanup.mjs';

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
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'timofey-evidence-'));
const chromeProcess=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile],{stdio:'ignore'});
const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
let socket,seq=0,primaryError;const pending=new Map(),failures=[];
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

 const scenarios=[
  {file:'17-07-26.html',tabs:['base','group','rules']},
  {file:'15-07-26.html',tabs:['strategy','base','substitution','example']},
  {file:'10-07-26.html',topics:['algorithm','multiplicity','signs','rational','special']}
 ];
 for(const {file,tabs,topics} of scenarios){
  const checks=tabs||topics;
  const url=origin+'/students/timofey/site/lessons/'+file;
  const predicate=name=>{
   const id=JSON.stringify('evidence-'+name),n=JSON.stringify(name);
   return tabs
    ? '(()=>{const t=document.getElementById('+id+');return !!t&&!t.hidden&&t.getClientRects().length>0&&document.querySelector("[data-tab="+ '+n+' +"]").getAttribute("aria-selected")==="true"})()'
    : '(()=>{const t=document.getElementById('+id+');return !!t&&t.classList.contains("active")&&document.querySelectorAll("#steps .step").length>0&&document.querySelectorAll("#steps .locked").length===0})()';
  };
  for(const name of checks){
   // Start with a new document to exercise direct entry as well as hashchange.
   await call('Page.navigate',{url:'about:blank'});
   await until('location.href==="about:blank"');
   const direct=url+'#evidence-'+name;
   await call('Page.navigate',{url:direct});
   await until('location.href==='+JSON.stringify(direct)+' && document.readyState!=="loading"');
   await until(predicate(name));
   const other=checks[(checks.indexOf(name)+1)%checks.length];
   await run('location.hash='+JSON.stringify('evidence-'+other));
   await until(predicate(other));
   assert.equal(await run('document.querySelectorAll("[id="+JSON.stringify(location.hash.slice(1))+"]").length'),1);
   console.log('PASS evidence anchor',file,name,'→',other);
  }
  await call('Page.navigate',{url:'about:blank'});
  await until('location.href==="about:blank"');
  await call('Page.navigate',{url:url+'#unknown-evidence'});
  await until('location.href==='+JSON.stringify(url+'#unknown-evidence')+' && document.readyState!=="loading"');
  const first=checks[0];
  const defaultCheck=tabs
   ? 'document.querySelector("[data-tab="+ '+JSON.stringify(first)+' +"]")?.getAttribute("aria-selected")==="true"'
   : 'document.querySelector(".topic-tab.active")?.dataset.topic==="algorithm" && document.querySelectorAll("#steps .locked").length>0';
  await until(defaultCheck);
 }
 console.log('PASS: all 12 July evidence anchors');
}catch(error){
 primaryError=error;
 throw error;
}finally{
 const cleanupErrors=[];
 try{socket?.close();}catch(error){cleanupErrors.push(error);}
 try{
  await stopBrowserChild(chromeProcess);
  await removeBrowserProfile(profile);
 }catch(error){cleanupErrors.push(error);}
 try{
  await new Promise((ok,no)=>{
   server.close(error=>error?no(error):ok());
   server.closeAllConnections();
  });
 }catch(error){cleanupErrors.push(error);}
 if(cleanupErrors.length)throw new AggregateError(primaryError?[primaryError,...cleanupErrors]:cleanupErrors,'Browser QA cleanup failed (primary error preserved when present)');
}

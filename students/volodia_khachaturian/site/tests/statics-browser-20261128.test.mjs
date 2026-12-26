import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../../');
const chrome=['google-chrome','google-chrome-stable','chromium','chromium-browser']
  .map(name=>spawnSync('which',[name],{encoding:'utf8'})).find(x=>x.status===0)?.stdout.trim();
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.pdf':'application/pdf','.tex':'text/plain'};

// Managed Work previews use the connected browser; a locally installed binary
// cannot start its own browser process there. CI still runs this entire test.
const browserUnavailable=process.env.SITES_MANAGED_LINUX_CONTAINER==='1'
  ?'Managed Work requires connected-browser QA; local Chromium launch is unavailable'
  :!chrome?'Chromium is unavailable in the test environment':false;
test('Statics 28.11 browser: layouts, all modes, quiz, disclosure, storage failure and keyboard',{skip:browserUnavailable,timeout:180000},async()=>{
  const errors=[],failedRequests=[];
  const registryPath=path.join(root,'students','volodia_khachaturian','site','lesson-registry.js');
  const {getLatestLesson}=await import(pathToFileURL(registryPath).href);
  const latest=getLatestLesson();
  assert.ok(latest?.href&&latest?.title,'Latest registered lesson is missing');
  const server=http.createServer((req,res)=>{
    try{
      const filename=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
      if(!filename.startsWith(root+path.sep)||!fs.existsSync(filename)||!fs.statSync(filename).isFile()){
        res.writeHead(404);res.end('Not found');return;
      }
      res.setHeader('Content-Type',types[path.extname(filename)]||'application/octet-stream');
      fs.createReadStream(filename).pipe(res);
    }catch{res.writeHead(500);res.end('Internal failure')}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  let browser=null,ws=null,profile=null;
  try{
    let port=0;
    for(let attempt=0;attempt<2&&!port;attempt++){
      profile=fs.mkdtempSync(path.join(os.tmpdir(),'volodia-qa-'));
      browser=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-first-run','--no-zygote','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile],{stdio:'ignore'});
      for(let i=0;i<200;i++){
        const file=path.join(profile,'DevToolsActivePort');
        if(fs.existsSync(file)){port=Number(fs.readFileSync(file,'utf8').split('\n')[0]);break;}
        if(browser.exitCode!==null)break;
        await sleep(70);
      }
      if(!port){browser.kill('SIGTERM');await sleep(250);fs.rmSync(profile,{force:true,recursive:true,maxRetries:12,retryDelay:100});}
    }
    assert.ok(port,'Chromium DevToolsActivePort not available');
    const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
    const tab=tabs.find(x=>x.type==='page');assert.ok(tab);
    ws=new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
    let serial=0;const pending=new Map();
    ws.onmessage=e=>{
      const m=JSON.parse(e.data);
      if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}
      if(m.method==='Runtime.exceptionThrown')errors.push((m.params?.exceptionDetails?.exception?.description||m.params?.exceptionDetails?.text||'Uncaught exception')+' @ '+(m.params?.exceptionDetails?.url||'unknown')+':'+(m.params?.exceptionDetails?.lineNumber??'?'));
      if(m.method==='Network.responseReceived'&&m.params?.response?.status>=400)failedRequests.push(m.params.response.url);
    };
    const call=(method,params={})=>new Promise((resolve,reject)=>{
      const id=++serial;
      pending.set(id,m=>m.error?reject(new Error(m.error.message)):resolve(m.result));
      ws.send(JSON.stringify({id,method,params}));
    });
    const evaluate=async expression=>{
      const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if(result.exceptionDetails)throw Error(result.exceptionDetails.text||'JavaScript exception');
      return result.result.value;
    };
    await call('Runtime.enable');await call('Page.enable');await call('Network.enable');

    const dir='/students/volodia_khachaturian/site/';
    async function navigate(filename,width=1440,dark=false){
      await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<=768});
      const url=origin+dir+filename;
      await call('Page.navigate',{url});
      for(let i=0;i<150;i++){
        const state=await evaluate('({url:location.href,ready:document.readyState})');
        if(state.url===url&&state.ready==='complete')break;
        if(i===149)throw Error('Page load timed out '+url);
        await sleep(50);
      }
      await evaluate(`(()=>{if(document.documentElement.dataset.theme!=='${dark?'dark':'light'}')document.getElementById('theme').click()})()`);
      await sleep(160); // Let the short theme transition finish before measuring or capturing.
      const state=await evaluate(`({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,theme:document.documentElement.dataset.theme,unlabeled:[...document.querySelectorAll('button')].filter(b=>!b.textContent.trim()&&!b.getAttribute('aria-label')&&!b.querySelector('img[alt]')?.getAttribute('alt')&&!b.getAttribute('aria-labelledby')).length})`);
      assert.ok(state.scroll<=state.width+1,'Page overflow '+filename+' '+width+' '+JSON.stringify(state));
      assert.equal(state.theme,dark?'dark':'light');assert.equal(state.unlabeled,0);
    }
    const artifacts=path.join(root,'volodia-statics-20261128-artifacts');
    fs.mkdirSync(artifacts,{recursive:true});
    async function screenshot(name){
      let options={format:'png',captureBeyondViewport:false};
      if(name.startsWith('28.11.26-lab'))await evaluate("document.getElementById('instrument').scrollIntoView({behavior:'instant'})");
      else{const metrics=await call('Page.getLayoutMetrics');const size=metrics.cssContentSize||metrics.contentSize;options={format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:size.width,height:Math.min(size.height,30000),scale:1}}}
      const shot=await call('Page.captureScreenshot',options);
      fs.writeFileSync(path.join(artifacts,name+'.png'),Buffer.from(shot.data,'base64'));
    }
    for(const page of ['28.11.26.html','28.11.26-lab.html?mode=arm','28.11.26-lab.html?mode=lever','28.11.26-lab.html?mode=beam']){
      for(const width of [1440,1024,900,768,390,320])for(const dark of [false,true]){
        await navigate(page,width,dark);
        if([1440,390].includes(width))await screenshot(page.split('.html')[0]+(page.includes('mode=')?'-'+page.split('mode=')[1]:'')+'-'+width+'-'+(dark?'dark':'light'));
      }
    }
    await navigate('28.11.26.html');
    assert.equal(await evaluate("document.querySelectorAll('.task').length"),10);
    assert.equal(await evaluate("document.querySelectorAll('.steps li:not([hidden])').length"),1);
    await evaluate("document.getElementById('step-start').click();document.getElementById('step-next').click()");
    assert.equal(await evaluate("document.querySelector('.steps [aria-current]').textContent.includes('Находим правое')"),true);
    await evaluate("document.getElementById('step-all').click()");
    assert.equal(await evaluate("document.querySelectorAll('.steps li:not([hidden])').length"),5);
    await evaluate("document.getElementById('step-start').click()");
    await evaluate("document.querySelector('#quiz [data-answer=bad]').click()");
    assert.equal(await evaluate("document.querySelector('#quiz .feedback').dataset.result"),'bad');
    await evaluate("document.querySelector('#quiz [data-answer=good]').click()");
    assert.equal(await evaluate("document.querySelector('#quiz .feedback').dataset.result"),'good');
    await evaluate("document.getElementById('quiz-reset').click()");
    assert.equal(await evaluate("document.querySelector('#quiz .feedback').textContent"),'');
    await evaluate("document.getElementById('check-0').click()");
    assert.equal(await evaluate("document.getElementById('progress').value"),1);
    await evaluate("document.getElementById('checks-reset').click()");
    assert.equal(await evaluate("document.getElementById('progress').value"),0);
    await evaluate("document.getElementById('poster-open').closest('details').open=true;document.getElementById('poster-open').click()");
    assert.equal(await evaluate("document.getElementById('poster-dialog').open"),true);
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    assert.equal(await evaluate("document.getElementById('poster-dialog').open"),false);
    assert.equal(await evaluate('document.activeElement.id'),'poster-open');
    await evaluate("document.querySelector('#task-10 .solution').open=false;window.dispatchEvent(new Event('beforeprint'))");
    assert.equal(await evaluate("[...document.querySelectorAll('details')].every(d=>d.open)"),true);
    await evaluate("window.dispatchEvent(new Event('afterprint'))");
    assert.equal(await evaluate("document.querySelector('#task-10 .solution').open"),false);
    await navigate('28.11.26-lab.html?mode=toString',390);
    assert.equal(await evaluate("document.getElementById('model-title').textContent"),'Плечо вертикальной силы');
    await navigate('28.11.26-lab.html?mode=arm',390);
    const set=async(id,value)=>evaluate(`(()=>{const e=document.getElementById('${id}');e.value='${value}';e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await set('angle',90);
    assert.equal(await evaluate("document.getElementById('arm-moment').textContent"),'0');
    await evaluate("document.getElementById('reset').click();document.querySelector('[data-preset=arm-task]').click()");
    assert.equal(await evaluate("document.getElementById('arm-moment').textContent"),'-3,6');
    await evaluate("document.querySelector('[data-mode=lever]').click()");
    assert.equal(await evaluate("document.getElementById('arm-controls').hidden"),true);
    await set('arm1',.17);await set('arm2',.23);await set('force1',40);
    await evaluate("document.getElementById('balance').click()");
    assert.equal(await evaluate("document.getElementById('lever-total').textContent"),'0');
    await evaluate("document.querySelector('[data-mode=beam]').click();document.querySelector('[data-preset=beam-offset]').click()");
    assert.equal(await evaluate("document.getElementById('beam-t1').textContent"),'280');
    assert.equal(await evaluate("document.getElementById('beam-t2').textContent"),'120');
    await set('length',1);
    assert.ok(await evaluate("Number(document.getElementById('center').value)<1"));
    await evaluate("document.getElementById('show-lines').click();document.getElementById('reset').click()");
    assert.equal(await evaluate("document.getElementById('show-lines').checked"),true);
    assert.equal(await evaluate("document.getElementById('length').value"),'4');
    assert.equal(await evaluate("document.getElementById('beam-t1').textContent"),'150');
    await set('length',1);
    await evaluate("document.querySelector('[data-preset=beam-offset]').click()");
    assert.equal(await evaluate("document.getElementById('beam-t1').textContent"),'280');
    await navigate('28.11.26.html',390);
    const blocked=await call('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Storage disabled','SecurityError')}});"});
    await navigate('28.11.26.html?storage=blocked',390);
    await evaluate("document.getElementById('theme').click();document.getElementById('step-next').click();document.getElementById('check-0').click()");
    assert.equal(await evaluate("document.getElementById('progress').value"),1);
    await navigate('28.11.26-lab.html?mode=beam&storage=blocked',320);
    assert.equal(await evaluate("document.getElementById('beam-t1').textContent"),'150');
    await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:blocked.identifier});
    assert.deepEqual(errors,[],'Uncaught exceptions');
    assert.deepEqual(failedRequests,[],'Failed resource requests');
  }finally{
    try{ws?.close()}catch{}
    if(browser){browser.kill('SIGTERM');await sleep(400)}
    if(profile)fs.rmSync(profile,{force:true,recursive:true,maxRetries:20,retryDelay:150});
    await new Promise(resolve=>server.close(resolve));
  }
});

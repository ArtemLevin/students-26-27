import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';

const site=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const chrome=process.env.CHROME_BIN||['google-chrome','google-chrome-stable','chromium','chromium-browser'].map(x=>spawnSync('which',[x],{encoding:'utf8'})).find(x=>x.status===0)?.stdout.trim();
assert.ok(chrome,'Chromium/Chrome is required for this browser regression');
const out=process.env.QA_OUT||path.join(os.tmpdir(),'timofey-281126-qa');
fs.mkdirSync(out,{recursive:true});
let profile,child;const startupErrors=[];
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const errors=[],pending=new Map();let ws,serial=0;
try{
  let port=0;
  for(let attempt=0;attempt<3&&!port;attempt++){
    profile=fs.mkdtempSync(path.join(os.tmpdir(),'timofey-281126-chrome-'));
    child=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
    child.stderr.on('data',x=>startupErrors.push(String(x)));
    const portFile=path.join(profile,'DevToolsActivePort');
    for(let i=0;i<500&&!fs.existsSync(portFile)&&child.exitCode===null;i++)await pause(40);
    if(fs.existsSync(portFile))port=Number(fs.readFileSync(portFile,'utf8').split('\n')[0]);
    else child.kill('SIGTERM');
  }
  assert.ok(port,'Chrome did not start: '+startupErrors.join('').slice(-2500));
  const targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(new Error(JSON.stringify(m.error))):p.resolve(m.result)}}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(JSON.stringify(m.params.args));});
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
  async function ev(fn,arg){const expression=typeof fn==='string'?fn:'('+fn.toString()+')('+JSON.stringify(arg)+')';const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
  async function go(name,hash=''){await send('Page.navigate',{url:pathToFileURL(path.join(site,name)).href+hash});for(let i=0;i<100;i++){if(await ev(()=>document.readyState==='complete'&&!!document.getElementById('theme')))return;await pause(30)}throw new Error('Page load timeout: '+name);}
  async function screenshot(name,width){const r=await send('Page.getLayoutMetrics'),size=r.cssContentSize||r.contentSize;const image=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width,height:Math.ceil(size.height),scale:1}});fs.writeFileSync(path.join(out,name),Buffer.from(image.data,'base64'));}
  await send('Page.enable');await send('Runtime.enable');
  for(const name of ['28.11.26.html','28.11.26-lab.html']){
    await go(name);
    for(const theme of ['dark','light']){
      await ev(v=>{if(document.documentElement.dataset.theme!==v)document.getElementById('theme').click()},theme);
      for(const width of [320,390,768,900,1024,1440]){
        await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
        const state=await ev(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,theme:document.documentElement.dataset.theme,ids:[...document.querySelectorAll('[id]')].map(x=>x.id),math:document.querySelectorAll('math').length,badControls:[...document.querySelectorAll('button,input,select')].filter(x=>x.tagName==='BUTTON'?!x.textContent.trim()&&!x.getAttribute('aria-label'):!x.labels?.length&&!x.getAttribute('aria-label')).map(x=>x.outerHTML),badMath:[...document.querySelectorAll('math merror')].length}));
        assert.equal(state.theme,theme);assert.ok(state.scroll<=state.width+1,`${name} ${theme} ${width}: overflow ${state.scroll}`);assert.equal(new Set(state.ids).size,state.ids.length);assert.ok(state.math>0);assert.equal(state.badMath,0);assert.deepEqual(state.badControls,[]);
        if([390,1440].includes(width))await screenshot(name+'-'+theme+'-'+width+'.png',width);
      }
    }
  }
  // Reflow at 125%, 150%, and 200% of the desktop text size.
  for(const name of ['28.11.26.html','28.11.26-lab.html']){
    await go(name);await send('Emulation.setDeviceMetricsOverride',{width:900,height:900,deviceScaleFactor:1,mobile:false});
    for(const size of [125,150,200]){await ev(size=>document.documentElement.style.fontSize=size+'%',size);assert.ok(await ev(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),name+' text zoom '+size)}
  }
  await go('28.11.26.html');
  assert.equal(await ev(()=>document.querySelectorAll('.tasks>li').length),10);
  assert.equal(await ev(()=>document.querySelectorAll('.tasks details').length),10);
  for(const id of ['square','bisectors','rhombus']){
    await ev(id=>document.querySelector('[data-stepper="'+id+'"] [data-start]').click(),id);
    assert.equal(await ev(id=>document.querySelector('[data-stepper="'+id+'"] [data-prev]').disabled,id),true);
    await ev(id=>document.querySelector('[data-stepper="'+id+'"] [data-next]').click(),id);
    assert.equal(await ev(id=>document.querySelector('[data-stepper="'+id+'"] .proof li[aria-current]').textContent.includes('Сопоставим'),id),id==='square');
    await ev(id=>document.querySelector('[data-stepper="'+id+'"] [data-all]').click(),id);
    assert.equal(await ev(id=>document.querySelectorAll('[data-stepper="'+id+'"] .proof li[hidden]').length,id),0);
    await ev(id=>document.querySelector('[data-stepper="'+id+'"] [data-start]').click(),id);
  }
  await ev(()=>{const q=document.querySelector('.quiz');q.querySelector('[data-option="1"]').click()});assert.match(await ev(()=>document.querySelector('.quiz .feedback').textContent),/Проверьте/);
  await ev(()=>document.querySelector('.quiz [data-option="0"]').click());assert.match(await ev(()=>document.querySelector('.quiz .feedback').textContent),/Верно/);
  await ev(()=>document.getElementById('quizReset').click());assert.equal(await ev(()=>document.querySelectorAll('.quiz [aria-pressed=true]').length),0);
  await ev(()=>{document.getElementById('checkReset').click();document.querySelector('[data-skill="0"]').click()});assert.equal(await ev(()=>document.getElementById('skillProgress').value),1);
  await ev(()=>document.getElementById('checkReset').click());assert.equal(await ev(()=>document.getElementById('skillProgress').value),0);
  for(const index of [0,1,2,3]){
    await ev(i=>document.querySelectorAll('[data-enlarge]')[i].click(),index);assert.equal(await ev(()=>document.getElementById('diagramDialog').open),true);
    assert.equal(await ev(()=>{const a=[...document.querySelectorAll('[id]')].map(x=>x.id);return a.length-new Set(a).size}),0);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    assert.equal(await ev(()=>document.getElementById('diagramDialog').open),false);for(let tick=0;tick<30;tick++){if(await ev(()=>document.activeElement.hasAttribute('data-enlarge')))break;await pause(20)}assert.equal(await ev(()=>document.activeElement.hasAttribute('data-enlarge')),true);
  }
  const links=await ev(()=>[...document.querySelectorAll('a[href]')].map(x=>x.getAttribute('href')));
  for(const href of links){const [file,anchor]=href.split('#');const target=path.resolve(site,file||'28.11.26.html');assert.ok(fs.existsSync(target),href);if(anchor&&file!=='28.11.26-lab.html')assert.match(fs.readFileSync(target,'utf8'),new RegExp('id="'+anchor+'"'));}
  await send('Emulation.setEmulatedMedia',{media:'print'});await ev(()=>window.dispatchEvent(new Event('beforeprint')));assert.equal(await ev(()=>[...document.querySelectorAll('.proof li')].some(x=>getComputedStyle(x).display==='none')),false);assert.equal(await ev(()=>[...document.querySelectorAll('details')].every(x=>x.open)),true);await ev(()=>window.dispatchEvent(new Event('afterprint')));await send('Emulation.setEmulatedMedia',{media:''});
  const dot=(u,v)=>u[0]*v[0]+u[1]*v[1],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],len=v=>Math.hypot(...v),cross=(u,v)=>u[0]*v[1]-u[1]*v[0];
  const near=(a,b,tolerance=1e-7)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
  async function parameters(values){await ev(values=>{for(const[k,v]of Object.entries(values)){const input=document.getElementById(k);input.value=v;input.dispatchEvent(new Event('input',{bubbles:true}))}},values);return ev(()=>({values:JSON.parse(document.getElementById('model').dataset.values),points:JSON.parse(document.getElementById('model').dataset.geometry),polygons:[...document.querySelectorAll('#model polygon')].map(x=>x.getAttribute('points'))}));}
  let cases=0;
  for(const mode of ['square','bisectors','rhombus']){
    await go('28.11.26-lab.html','#'+mode);assert.equal(await ev(()=>document.getElementById('mode').value),mode);assert.equal(await ev(()=>document.getElementById('returnLesson').getAttribute('href')),'28.11.26.html#'+mode);
    const grid=mode==='square'?[1,4,16].flatMap(a=>[1,9,16].map(b=>({a,b}))):mode==='bisectors'?[2,10].flatMap(p=>[1.25,2,3].flatMap(ratio=>[30,90,150].map(angle=>({p,ratio,angle})))):[2,14].flatMap(s=>[15,30,60,75].map(phi=>({s,phi})));
    for(const input of grid){const {values:v,points:g,polygons}=await parameters(input);cases++;assert.ok(Object.values(v).every(x=>typeof x!=='number'||Number.isFinite(x)));assert.ok(polygons.every(x=>!x.includes('NaN')));
      if(mode==='square'){
        near(dot(sub(g.A,g.C),sub(g.B,g.C)),0);near(len(sub(g.K,g.L)),len(sub(g.L,g.M)));near(len(sub(g.L,g.M)),len(sub(g.M,g.N)));near(len(sub(g.M,g.N)),len(sub(g.N,g.K)));near(cross(sub(g.L,g.A),sub(g.C,g.A)),0);near(cross(sub(g.K,g.B),sub(g.C,g.B)),0);near(len(sub(g.A,g.M)),input.a);near(len(sub(g.B,g.N)),input.b);near(len(sub(g.K,g.L))**2,input.a*input.b);near(v.S,input.a*input.b);
      }else if(mode==='bisectors'){
        const cosine=(u,w)=>dot(u,w)/len(u)/len(w);near(cosine(sub(g.B,g.A),sub(g.M,g.A)),cosine(sub(g.M,g.A),sub(g.D,g.A)));near(cosine(sub(g.A,g.B),sub(g.N,g.B)),cosine(sub(g.N,g.B),sub(g.C,g.B)));near(cross(sub(g.M,g.C),sub(g.D,g.C)),0);near(cross(sub(g.N,g.C),sub(g.D,g.C)),0);near(len(sub(g.M,g.C))+len(sub(g.C,g.D))+len(sub(g.D,g.N)),len(sub(g.M,g.N)));near(v.MN,len(sub(g.M,g.N)));
      }else{
        near(len(sub(g.A,g.B)),len(sub(g.B,g.C)));near(dot(sub(g.C,g.A),sub(g.D,g.B)),0);near(dot(sub(g.O,g.H),sub(g.C,g.D)),0);const distance=Math.abs(cross(sub(g.B,g.A),sub(g.O,g.A)))/len(sub(g.B,g.A));near(distance,v.r);near(len(sub(g.D,g.F)),2*v.r);near(len(sub(g.O,g.H)),v.r);
      }
    }
    await ev(()=>document.getElementById('reset').click());assert.equal(await ev(()=>[...document.querySelectorAll('[data-mode]:not([hidden]) input')].every(x=>x.value===x.defaultValue)),true);
  }
  const injected=await send('Page.addScriptToEvaluateOnNewDocument',{source:'Object.defineProperty(window,"localStorage",{get(){throw new Error("storage disabled for QA")}})'});
  for(const name of ['28.11.26.html','28.11.26-lab.html']){await go(name);await ev(()=>document.getElementById('theme').click());assert.equal(await ev(()=>document.documentElement.dataset.theme),'light');}
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:injected.identifier});assert.deepEqual(errors,[]);
  console.log('PASS: 24 viewport/theme renders, 6 text zoom checks, '+cases+' independent geometry cases, steppers, quiz, checklist, dialog/focus, print, deep links and blocked storage.');
}finally{ws?.close();child?.kill('SIGTERM');}

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {LESSONS as EXPECTED_LESSONS} from '../lesson-registry.js';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../../');
const chrome=['google-chrome','google-chrome-stable','chromium','chromium-browser']
  .map(cmd=>spawnSync('which',[cmd],{encoding:'utf8'})).find(r=>r.status===0)?.stdout.trim();
if(!chrome)throw new Error('BROWSER_NOT_AVAILABLE: Chromium missing');
const server=http.createServer((req,res)=>{
  try{
    const requestPath=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const target=path.resolve(ROOT,'.'+requestPath);
    if(!target.startsWith(ROOT+path.sep)||!fs.existsSync(target)||!fs.statSync(target).isFile()){
      res.writeHead(404);res.end('Not found');return;
    }
    res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript',
      '.css':'text/css','.pdf':'application/pdf','.json':'application/json','.png':'image/png'})[path.extname(target)]||'application/octet-stream');
    fs.createReadStream(target).pipe(res);
  }catch(error){res.writeHead(500);res.end(String(error));}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const host='http://127.0.0.1:'+server.address().port;
let profile=fs.mkdtempSync(path.join(os.tmpdir(),'jaroslav1510-'));
let chromeProcess;
let chromeStderr='';
function launchChrome(){
  chromeStderr='';
  chromeProcess=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu',
    '--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile],{stdio:['ignore','ignore','pipe']});
  chromeProcess.stderr.on('data',chunk=>{chromeStderr=(chromeStderr+String(chunk)).slice(-3500);});
}
launchChrome();
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;const pending=new Map(),errors=[],bad=[];let id=0;
try{
  let port;
  for(let attempt=1;attempt<=3&&!port;attempt++){
    if(attempt>1){
      console.warn('CHROME_START_RETRY',JSON.stringify({attempt,exitCode:chromeProcess.exitCode,stderr:chromeStderr.slice(-1000)}));
      chromeProcess.kill('SIGKILL');
      await wait(180);
      try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:4,retryDelay:150})}catch(_){}
      profile=fs.mkdtempSync(path.join(os.tmpdir(),'jaroslav1510-retry-'));
      launchChrome();
    }
    for(let i=0;i<170;i++){
      const file=path.join(profile,'DevToolsActivePort');
      if(fs.existsSync(file)){port=Number(fs.readFileSync(file,'utf8').split('\n')[0]);break;}
      if(chromeProcess.exitCode!==null)break;
      await wait(100);
    }
  }
  assert.ok(port,'Chrome DevTools port available; stderr: '+chromeStderr.slice(-1800));
  const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  const target=tabs.find(x=>x.type==='page');assert.ok(target);
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((yes,no)=>{ws.onopen=yes;ws.onerror=no;});
  ws.onmessage=e=>{
    const item=JSON.parse(e.data);
    if(item.id&&pending.has(item.id)){const callback=pending.get(item.id);pending.delete(item.id);callback(item);}
    if(item.method==='Runtime.exceptionThrown')errors.push(item.params?.exceptionDetails?.exception?.description||item.params?.exceptionDetails?.text);
    if(item.method==='Network.responseReceived'&&item.params?.response?.status>=400)
      bad.push(item.params.response.url+': '+item.params.response.status);
  };
  const call=(method,params={})=>new Promise((resolve,reject)=>{
    const serial=++id;pending.set(serial,result=>result.error?reject(Error(result.error.message)):resolve(result.result));
    ws.send(JSON.stringify({id:serial,method,params}));
  });
  const evalJS=async expression=>{
    const x=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(x.exceptionDetails)throw Error(x.exceptionDetails.exception?.description||x.exceptionDetails.text);
    return x.result.value;
  };
  await call('Runtime.enable');await call('Page.enable');await call('Network.enable');
  const artifact=path.join(ROOT,'jaroslav-editorial-qa-artifacts');fs.mkdirSync(artifact,{recursive:true});
  async function visit(page,width,dark){
    await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<=768});
    const url=host+'/students/jaroslav_gavrilov/site/'+page;
    await call('Page.navigate',{url});
    let state;
    for(let i=0;i<130;i++){
      state=await evalJS('({url:location.href,ready:document.readyState})');
      if(state.url.startsWith(url)&&state.ready==='complete')break;
      await wait(80);
    }
    assert.equal(state?.ready,'complete');
    await evalJS('document.documentElement.dataset.theme='+JSON.stringify(dark?'dark':'light'));
    await wait(40);
    const r=await evalJS('({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth})');
    assert.ok(r.scroll<=r.client+2,page+' width='+width+' dark='+dark+' overflow '+JSON.stringify(r));
  }
  async function screenshot(name){const s=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(artifact,name+'.png'),Buffer.from(s.data,'base64'));}
  // 26.11.26: responsive lesson, interactive models and registry-driven map evidence.
  for(const width of [320,390,768,1024,1440]){
    for(const page of ['26.11.26.html','26.11.26-lab.html']){
      for(const dark of [false,true]){
        await visit(page,width,dark);
        if(width===390||width===1440)await screenshot(page+'-'+width+(dark?'-dark':'-light'));
      }
    }
  }
  await visit('26.11.26.html',1440,false);
  const workLesson=await evalJS(`(()=>{
    const form=document.querySelector('#quickCheck');
    for(const [name,value] of [['q1','b'],['q2','c'],['q3','a']])form.querySelector('input[name="'+name+'"][value="'+value+'"]').checked=true;
    form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    const feedback=document.querySelector('#quizFeedback').textContent;
    form.reset();const reset=document.querySelector('#quizFeedback').textContent;
    const answer=document.querySelector('.task details');answer.querySelector('summary').click();
    return {tasks:document.querySelectorAll('.task').length,math:document.querySelectorAll('math').length,feedback,reset,open:answer.open,anchors:['units','model','joint','sequence','plan','pairs'].every(id=>document.getElementById(id)),poster:document.querySelector('.poster')?.getAttribute('src')};
  })()`);
  assert.equal(workLesson.tasks,10);assert.ok(workLesson.math>=10);assert.ok(workLesson.feedback.includes('3 из 3'));assert.equal(workLesson.reset,'');assert.equal(workLesson.open,true);assert.equal(workLesson.anchors,true);assert.equal(workLesson.poster,'../images/26.11.26.png');
  await visit('26.11.26-lab.html#joint',1440,false);
  const workLab=await evalJS(`(()=>{
    const el=id=>document.getElementById(id),set=(id,value)=>{el(id).value=value;el(id).dispatchEvent(new Event('input',{bubbles:true}))};
    const initial=el('jointResult').textContent;
    set('a',6);const changed=el('jointResult').textContent;el('jointReset').click();const reset=el('jointResult').textContent;
    const sequence=el('seqResult').textContent;set('x',6);const wrong=el('seqResult').textContent;el('seqReset').click();const seqReset=el('seqResult').textContent;
    const pairs=el('pairsResult').textContent;set('ab',1);set('bc',12);set('ca',12);const invalid=el('pairsResult').textContent;el('pairsReset').click();const pairReset=el('pairsResult').textContent;
    return {initial,changed,reset,sequence,wrong,seqReset,pairs,invalid,pairReset};
  })()`);
  assert.ok(workLab.initial.includes('2 ч'));assert.ok(workLab.changed.includes('3 ч'));assert.equal(workLab.reset,workLab.initial);assert.ok(workLab.sequence.includes('Условие выполнено'));assert.ok(workLab.wrong.includes('пока не выполнено'));assert.equal(workLab.seqReset,workLab.sequence);assert.ok(workLab.pairs.includes('160 мин'));assert.ok(workLab.invalid.includes('невозможен'));assert.equal(workLab.pairReset,workLab.pairs);
  await visit('index.html',1440,false);
  const newWorkEvidence=await evalJS(`(()=>{const ids=['ege11_01','ege11_02','ege11_03','ege11_07','ege11_08','ege11_09','ege11_17','ege11_18','ege11_19','ege11_20'];const all=window.COMPETENCY_MAP_DATA.groups.flatMap(g=>g.items);const linked=ids.every(id=>all.find(x=>x.id===id)?.relatedMaterials?.some(m=>m.href.startsWith('26.11.26.html#')));return {linked,latest:document.getElementById('latestLessonCta').getAttribute('href'),studied:document.querySelectorAll('[data-status="studied"]').length}})()`);
  assert.equal(newWorkEvidence.linked,true);assert.equal(newWorkEvidence.latest,[...EXPECTED_LESSONS].sort((a,b)=>b.date.localeCompare(a.date))[0].href);assert.ok(newWorkEvidence.studied>0);
  // 30.11.26: preserve historical evidence and confirm all new evidence anchors are projected.
  const mixtureLesson=EXPECTED_LESSONS.find(x=>x.date==='2026-11-30');
  assert.ok(mixtureLesson,'November 30 lesson is registered');
  assert.equal(EXPECTED_LESSONS.filter(x=>x.date==='2026-11-30').length,1);
  const mixtureEvidence=await evalJS(`(()=>{const outcomes=${JSON.stringify(mixtureLesson.outcomes)};const all=window.COMPETENCY_MAP_DATA.groups.flatMap(g=>g.items);return outcomes.every(o=>all.find(x=>x.id===o.competencyId)?.relatedMaterials?.some(m=>m.href==='30.11.26.html#'+o.evidenceAnchor))})()`);
  assert.equal(mixtureEvidence,true,'all November 30 evidence links are present on the map');
  for(const width of [375,390,768,1024,1440]){
    for(const page of ['15.10.26.html','15.10.26-lab.html']){
      for(const dark of [false,true]){
        await visit(page,width,dark);
        if((width===390||width===1440)&&!dark)await screenshot(page+'-'+width);
      }
    }
  }
  await visit('15.10.26.html',1440,false);
  const lesson=await evalJS('({charts:document.querySelectorAll("svg[data-graph] path").length,anchors:["method","cos","sin","tan","line","crossing","recall"].every(x=>document.getElementById(x)),math:document.querySelectorAll("main math").length,plotMath:document.querySelectorAll("svg[data-graph] foreignObject math").length,fractions:document.querySelectorAll("main mfrac").length,semantic:[...document.querySelectorAll("main math")].every(x=>x.namespaceURI==="http://www.w3.org/1998/Math/MathML"),work:[...document.querySelectorAll(".math")].every(x=>x.querySelector("math"))})');
  assert.equal(lesson.anchors,true);assert.ok(lesson.charts>=5,'all five plots rendered');
  assert.ok(lesson.math>=100,'lesson and chart labels use native MathML');
  assert.ok(lesson.plotMath>=35,'chart coordinates and ticks use MathML');
  assert.ok(lesson.fractions>=20,'fractions use mfrac');
  assert.equal(lesson.semantic,true);assert.equal(lesson.work,true);
  await visit('15.10.26-lab.html?mode=cos',1440,false);
  let data=await evalJS('({mode:document.querySelector("[data-mode=cos]").getAttribute("aria-pressed"),a:document.querySelector("#point-a math").getAttribute("aria-label"),b:document.querySelector("#point-b math").getAttribute("aria-label"),formula:document.querySelector("#formula math").getAttribute("aria-label"),semantic:document.querySelector("#formula math").namespaceURI})');
  assert.equal(data.mode,'true');assert.equal(data.a,'A (0; 0,5)');assert.equal(data.b,'B (π; −2,5)');
  assert.equal(data.semantic,'http://www.w3.org/1998/Math/MathML');
  assert.ok(data.formula.includes('3/2'));
  const edited=await evalJS('(()=>{const b=document.querySelector("#b");b.value="0";b.dispatchEvent(new Event("input",{bubbles:true}));return {a:document.querySelector("#point-a math").getAttribute("aria-label"),b:document.querySelector("#point-b math").getAttribute("aria-label")};})()');
  assert.equal(edited.a,'A (0; 1,5)');assert.equal(edited.b,'B (π; −1,5)');
  const reset=await evalJS('(()=>{document.querySelector("#reset").click();return document.querySelector("#point-a math").getAttribute("aria-label");})()');
  assert.equal(reset,'A (0; 0,5)');
  const tan=await evalJS('(()=>{document.querySelector("[data-mode=tan]").click();return {a:document.querySelector("#point-a math").getAttribute("aria-label"),b:document.querySelector("#point-b math").getAttribute("aria-label")};})()');
  assert.equal(tan.a,'A (0; −1,5)');assert.equal(tan.b,'B (π/4; 0,5)');
  const crossing=await evalJS('(()=>{document.querySelector("[data-mode=crossing]").click();return {a:document.querySelector("#point-a math").getAttribute("aria-label"),hidden:document.querySelector("#sliders").hidden,math:document.querySelectorAll("#formula math msub").length};})()');
  assert.equal(crossing.a,'P (−5; −11)');assert.equal(crossing.hidden,true);assert.equal(crossing.math,2);
  const compare=await evalJS('(()=>{document.querySelector("#compare-toggle").click();return {hidden:document.querySelector("#compare").hidden,plot:document.querySelector("#baseline-chart path")!==null};})()');
  assert.deepEqual(compare,{hidden:false,plot:true});
  const mathLab=await evalJS('({native:[...document.querySelectorAll("math")].every(x=>x.namespaceURI==="http://www.w3.org/1998/Math/MathML"),svg:document.querySelectorAll("#lab-chart foreignObject math").length,base:document.querySelector("#baseline-formula math")!==null})');
  assert.equal(mathLab.native,true);assert.ok(mathLab.svg>=8);assert.equal(mathLab.base,true);

  // 22 October: full lesson release gate (including printed answers and graph semantics).
  for (const width of [360,390,768,1024,1440]) {
    for (const dark of [false,true]) {
      await visit('22.10.26.html',width,dark);
      const lesson22=await evalJS('(()=>{const sections=[...document.querySelectorAll("main .section")];const tasks=[...document.querySelectorAll("details.task")];const ids=[...document.querySelectorAll("[id]")].map(el=>el.id);const points=[...document.querySelectorAll("#graphPoints circle")].map(el=>({x:Number(el.getAttribute("cx")),y:Number(el.getAttribute("cy"))}));return {sections:sections.length,tasks:tasks.length,closed:tasks.every(t=>!t.open),duplicates:ids.length-new Set(ids).size,graph:document.getElementById("curve").getAttribute("d").length,points,svgAccessible:document.getElementById("exampleGraph").getAttribute("aria-labelledby")==="chartTitle chartDesc",links:[...document.querySelectorAll("a[href]")].filter(a=>a.href.includes("22.10.26")).length,theme:document.documentElement.dataset.theme}})()');
      assert.equal(lesson22.sections,8,'lesson has eight editorial sections');
      assert.equal(lesson22.tasks,10,'Path A has ten native disclosure tasks');
      assert.equal(lesson22.closed,true,'answer disclosures are initially closed');
      assert.equal(lesson22.duplicates,0,'lesson has no duplicate IDs');
      assert.ok(lesson22.graph>100,'computed exponential chart is drawn');
      assert.deepEqual(lesson22.points,[{x:250,y:284},{x:325,y:262}],'graph points match f(x)=2^x-3');
      assert.equal(lesson22.svgAccessible,true,'SVG has a readable description');
      assert.ok(lesson22.links>=2,'existing PDF and TeX lesson resources');
      assert.equal(lesson22.theme,dark?'dark':'light','lesson theme state');
      const mathAudit=await evalJS('({total:document.querySelectorAll("main math").length,mathFractions:document.querySelectorAll("main mfrac").length,mathPowers:document.querySelectorAll("main msup").length,mathRoots:document.querySelectorAll("main mroot").length,svgMath:document.querySelectorAll("#exampleGraph foreignObject math").length,legacy:document.querySelectorAll("main sup,main sub,main .frac,main .math").length})');
      assert.ok(mathAudit.total>=100,'all formulas use MathML');
      assert.ok(mathAudit.mathFractions>=15,'fractions use mfrac');
      assert.ok(mathAudit.mathPowers>=20,'powers use msup');
      assert.ok(mathAudit.mathRoots>=1,'nth roots use mroot');
      assert.ok(mathAudit.svgMath>=12,'SVG labels use MathML');
      const namespaces=await evalJS('({native:[...document.querySelectorAll("main math")].every(x=>x.namespaceURI==="http://www.w3.org/1998/Math/MathML"),svg:[...document.querySelectorAll("#exampleGraph foreignObject math")].every(x=>x.namespaceURI==="http://www.w3.org/1998/Math/MathML"),taskAnswers:[...document.querySelectorAll("details.task")].every(x=>x.querySelector("summary math")&&x.querySelector(".ans math"))})');
      assert.equal(namespaces.native,true,'all fragments have MathML namespace');
      assert.equal(namespaces.svg,true,'plot labels are MathML');
      assert.equal(namespaces.taskAnswers,true,'each task and answer contains native MathML');
      assert.equal(mathAudit.legacy,0,'no legacy HTML math');

      if(width===390||width===1440)await screenshot('lesson-221026-'+width+'-'+(dark?'dark':'light'));
    }
  }
  await visit('22.10.26.html',390,false);
  await evalJS('document.getElementById("star").scrollIntoView({block:"start",behavior:"instant"})');
  await wait(60);
  await screenshot('lesson-221026-star-390-light');
  await evalJS('document.getElementById("graph").scrollIntoView({block:"start",behavior:"instant"})');
  await wait(60);
  await screenshot('lesson-221026-graph-390-light');
  await visit('22.10.26.html',1440,false);
  const printTest=await evalJS('(()=>{const tasks=[...document.querySelectorAll("details.task")];tasks[0].open=true;const prior=tasks.map(t=>t.open);window.dispatchEvent(new Event("beforeprint"));const visible=tasks.every(t=>t.open);window.dispatchEvent(new Event("afterprint"));return {visible,prior,restored:tasks.map(t=>t.open)}})()');
  assert.equal(printTest.visible,true,'print exposes all 10 answers');
  assert.deepEqual(printTest.restored,printTest.prior,'print restores exact disclosure state');
  await call('Page.bringToFront');
  await evalJS('(()=>{const task=document.querySelector("details.task");task.open=false;task.querySelector("summary").focus();})()');
  assert.equal(await evalJS('document.activeElement?.tagName'),'SUMMARY','disclosure receives keyboard focus');
  await evalJS('document.querySelector("details.task summary").click()');
  assert.equal(await evalJS('document.querySelector("details.task").open'),true,'focused native disclosure remains interactive');
  await evalJS('document.getElementById("themeToggle").click()');
  assert.equal(await evalJS('document.documentElement.dataset.theme'),'dark','lesson toggle activates dark mode');
  // 26 October: verify the newly published logarithm lesson on mobile and desktop.
  for (const width of [390,768,1440]) {
    for (const dark of [false,true]) {
      await visit('26.10.26.html',width,dark);
      const logMetrics=await evalJS('(()=>({chapters:document.querySelectorAll("main .chapter").length,tasks:document.querySelectorAll(".tasks li").length,ids:(()=>{const x=[...document.querySelectorAll("[id]")].map(el=>el.id);return x.length-new Set(x).size})(),poster:[...document.querySelectorAll("img")].some(img=>img.getAttribute("src")==="../images/26.10.26.png"),answersHidden:document.getElementById("answers").hidden,links:[...document.querySelectorAll("a[href]")].filter(el=>/(26\.10\.26\.(pdf|tex|png))/.test(el.getAttribute("href"))).length}))()');
      assert.equal(logMetrics.chapters,8,'eight grounded sections');
      assert.equal(logMetrics.tasks,10,'ten tasks from the checklist');
      assert.equal(logMetrics.ids,0,'new lesson has unique IDs');
      assert.equal(logMetrics.poster,true,'poster exists');
      assert.equal(logMetrics.answersHidden,true,'answers start concealed');
      assert.equal(logMetrics.links,3,'published PDF, TeX and poster');
      if((width===390||width===1440)&&!dark)await screenshot('lesson-261026-'+width+'-light');
    }
  }
  await visit('26.10.26.html',1440,false);
  const logInteraction=await evalJS('(()=>{const count=document.getElementById("stepCount");const before=count.textContent;document.getElementById("nextStep").click();const after=count.textContent;document.getElementById("toggleAnswers").click();const answersVisible=!document.getElementById("answers").hidden;document.getElementById("themeToggle").click();return {before,after,answersVisible,dark:document.documentElement.dataset.theme==="dark"}})()');
  assert.deepEqual(logInteraction,{before:'1 / 4',after:'2 / 4',answersVisible:true,dark:true},'stepper, answer disclosure and theme are functional');
  await visit('index.html',1440,false);
  const lesson22Linked=await evalJS('(()=>{const latest=document.getElementById("latestLessonCta").getAttribute("href");const ids=["ege08_04","ege08_02","ege08_03","ege08_06","ege07_07","ege10_01","ege10_02","ege10_09","ege10_05","ege10_12","ege12_12","ege12_15"];const items=window.COMPETENCY_MAP_DATA.groups.flatMap(g=>g.items);return {latest,allEvidence:ids.every(id=>{const item=items.find(x=>x.id===id);return item?.evidence?.some(e=>e.text?.includes("22.10.2026"));}),graphLink:items.find(x=>x.id==="ege12_12")?.material?.href}})()');
  const expectedLatest=[...EXPECTED_LESSONS].sort((a,b)=>b.date.localeCompare(a.date))[0].href;
  assert.equal(lesson22Linked.latest,expectedLatest,'the cabinet shows the latest registered lesson');
  assert.equal(lesson22Linked.allEvidence,true,'all 12 linked competencies reference this lesson');
  assert.equal(lesson22Linked.graphLink,'22.10.26.html#graph');
  const logEvidence=await evalJS('(()=>{const ids=["ege08_08","ege08_09","ege08_10","ege08_11","ege08_02","ege08_03","ege08_06"];const items=window.COMPETENCY_MAP_DATA.groups.flatMap(g=>g.items);return ids.every(id=>{const item=items.find(x=>x.id===id);return item?.evidence?.some(e=>e.text?.includes("26.10.2026"))})})()');
  assert.equal(logEvidence,true,'all seven logarithm lesson outcomes have evidence and deep links');
  const newEvidence=await evalJS('(()=>{const ids=["ege07_08","ege08_08","ege08_10","ege08_11","ege07_02","ege10_09","ege10_12","ege12_13","ege12_15"];const all=window.COMPETENCY_MAP_DATA.groups.flatMap(g=>g.items);return ids.every(id=>{const x=all.find(t=>t.id===id);return x?.evidence?.some(e=>e.text?.includes("29.10.2026"))&&x?.material?.href.startsWith("29.10.26.html#")})})()');
  assert.equal(newEvidence,true,'all nine 29 October competencies have evidence and deep links');
  console.log('JAROSLAV_221026_RELEASE_GATE_PASS',JSON.stringify({printTest,lesson22Linked}));


  // 29 October: new lesson, poster, linked laboratory and graphical state.
  for (const width of [390,768,1440]) {
    for (const dark of [false,true]) {
      await visit('29.10.26.html',width,dark);
      const lesson29=await evalJS('(()=>{const ids=[...document.querySelectorAll("[id]")].map(x=>x.id);return {tasks:document.querySelectorAll(".tasks li").length,sections:document.querySelectorAll("main .section").length,poster:document.querySelector(".poster")?.getAttribute("src"),lab:!!document.querySelector("a[href=\\"29.10.26-lab.html\\"]"),duplicates:ids.length-new Set(ids).size,answersHidden:document.getElementById("answers").hidden,overflow:document.documentElement.scrollWidth>innerWidth+2}})()');
      assert.equal(lesson29.tasks,10,'29 October checklist has 10 tasks');
      assert.equal(lesson29.sections,6,'six lesson chapters including poster');
      assert.equal(lesson29.poster,'../images/29.10.26.png','watercolor poster available');
      assert.equal(lesson29.lab,true,'laboratory link available');
      assert.equal(lesson29.duplicates,0,'unique lesson IDs');
      assert.equal(lesson29.answersHidden,true,'answers concealed initially');
      assert.equal(lesson29.overflow,false,'lesson viewport safe '+width);
      if((width===390||width===1440)&&!dark)await screenshot('lesson-291026-'+width+'-light');
    }
  }
  await visit('29.10.26.html',1440,false);
  const taskInteraction=await evalJS('(()=>{document.getElementById("toggle").click();return {shown:!document.getElementById("answers").hidden,expanded:document.getElementById("toggle").getAttribute("aria-expanded")}})()');
  assert.deepEqual(taskInteraction,{shown:true,expanded:'true'},'29 October answer disclosure');
  for (const width of [390,1440]) {
    for (const dark of [false,true]) {
      await visit('29.10.26-lab.html',width,dark);
      const labMetrics=await evalJS('(()=>({path:document.getElementById("curve").getAttribute("d").length,dots:document.querySelectorAll("#markers circle").length,a:document.getElementById("base").value,b:document.getElementById("shift").value,overflow:document.documentElement.scrollWidth>innerWidth+2}))()');
      assert.ok(labMetrics.path>100,'lab graph path rendered');
      assert.equal(labMetrics.dots,2,'both node points shown');
      assert.equal(labMetrics.a,'2','initial logarithm base');
      assert.equal(labMetrics.b,'-3','initial vertical shift');
      assert.equal(labMetrics.overflow,false,'lab viewport safe '+width);
    }
  }
  await visit('29.10.26-lab.html',1440,false);
  const labChange=await evalJS('(()=>{const base=document.getElementById("base");document.getElementById("snapshot").click();base.value="0.5";base.dispatchEvent(new Event("change",{bubbles:true}));const direction=document.getElementById("direction").textContent;const visible=!document.getElementById("comparison").hidden;document.getElementById("reset").click();return {direction,visible,reset:document.getElementById("base").value}})()');
  assert.deepEqual(labChange,{direction:'Убывает',visible:true,reset:'2'},'graph recalculation, comparison and reset');

  // 2 November: newest page, native MathML, answer disclosure and both research modes.
  for(const width of [390,768,1440]){
    for(const dark of [false,true]){
      await visit('02.11.26.html',width,dark);
      const lesson02=await evalJS('(()=>{const ids=[...document.querySelectorAll("[id]")].map(x=>x.id);return {tasks:document.querySelectorAll(".tasks li").length,sections:document.querySelectorAll("main .section").length,math:document.querySelectorAll("math").length,duplicates:ids.length-new Set(ids).size,answersHidden:document.getElementById("answers").hidden,overflow:document.documentElement.scrollWidth>innerWidth+2}})()');
      assert.equal(lesson02.tasks,10,'2 November training: 10 exercises');
      assert.equal(lesson02.sections,7,'2 November: seven thematic sections');
      assert.ok(lesson02.math>=5,'2 November renders mathematical expressions in MathML');
      assert.equal(lesson02.duplicates,0,'2 November: unique section and control IDs');
      assert.equal(lesson02.answersHidden,true,'2 November answers initially hidden');
      assert.equal(lesson02.overflow,false,'2 November lesson responsive viewport '+width);
      await visit('02.11.26-lab.html',width,dark);
      const graph02=await evalJS('(()=>({path:document.getElementById("logPath").getAttribute("d").length,points:document.querySelectorAll("#logMarkers circle").length,f3:document.getElementById("f3").textContent,f9:document.getElementById("f9").textContent,f27:document.getElementById("f27").textContent,overflow:document.documentElement.scrollWidth>innerWidth+2}))()');
      assert.ok(graph02.path>100,'logarithmic function graph renders');
      assert.equal(graph02.points,4,'logarithmic anchor points shown');
      assert.deepEqual([graph02.f3,graph02.f9,graph02.f27],['2','4','6'],'node points agree with lesson');
      assert.equal(graph02.overflow,false,'2 November laboratory responsive viewport '+width);
    }
  }
  await visit('02.11.26.html',1440,false);
  const novemberAnswers=await evalJS('(()=>{const t=document.getElementById("toggle");t.click();return {expanded:t.getAttribute("aria-expanded"),shown:!document.getElementById("answers").hidden}})()');
  assert.deepEqual(novemberAnswers,{expanded:'true',shown:true},'2 November answers disclosure works');
  await visit('02.11.26-lab.html',1440,false);
  const graphChanged=await evalJS('(()=>{document.getElementById("a").value="2";document.getElementById("a").dispatchEvent(new Event("input",{bubbles:true}));const result=document.getElementById("f27").textContent;document.getElementById("resetGraph").click();return {result,reset:document.getElementById("a").value}})()');
  assert.equal(graphChanged.reset,'3','log graph reset works');
  assert.notEqual(graphChanged.result,'6','log parameter changes results');
  await evalJS('location.hash="#time"');
  await wait(120);
  const timeInitial=await evalJS('(()=>({visible:!document.getElementById("timePanel").hidden,ratio:document.getElementById("ratio").textContent,good:document.getElementById("good").textContent}))()');
  assert.deepEqual(timeInitial,{visible:true,ratio:'0,43',good:'1,5 с'},'observed time at 3.5 seconds');
  const timeExtended=await evalJS('(()=>{document.querySelectorAll("[data-duration]")[1].click();return {ratio:document.getElementById("ratio").textContent,good:document.getElementById("good").textContent}})()');
  assert.deepEqual(timeExtended,{ratio:'0,4',good:'2 с'},'longer observation includes second suitable interval');

  // Independent QA of the redesigned student cabinet and monthly archive.
  const archiveMeasures=[];
  for (const width of [360,390,768,1024,1440]) {
    for (const dark of [false,true]) {
      await visit('index.html',width,dark);
      const mainMetrics=await evalJS('({map:document.querySelectorAll("#radialMap .radial-cell").length,total:document.getElementById("totalStat").textContent,latest:document.getElementById("latestLessonCta").getAttribute("href"),visible:document.querySelectorAll(".atlas-outcome strong").length})');
      assert.ok(mainMetrics.map>150,'radial map must render at '+width);
      assert.equal(Number(mainMetrics.total),mainMetrics.map,'total must come from map');
      assert.ok(mainMetrics.latest?.endsWith('.html'),'latest real lesson');
      assert.ok(mainMetrics.visible>0,'lesson outcomes use catalogue labels');
      if((width===390||width===1440)&&!dark)await screenshot('index-'+width+'-light');
      await visit('archive.html',width,dark);
      await wait(170);
      const archive=await evalJS('(()=>{const tiles=[...document.querySelectorAll(".archive-tile")];const heights=tiles.map(t=>Math.round(t.getBoundingClientRect().height));const grid=document.querySelector(".archive-month-grid");const columns=getComputedStyle(grid).gridTemplateColumns.split(" ").length;return {count:tiles.length,months:document.querySelectorAll(".archive-month").length,columns,delta:Math.max(...heights)-Math.min(...heights),dates:tiles.map(t=>t.querySelector("time").dateTime),clipped:tiles.some(t=>t.scrollHeight>t.clientHeight+4)}})()');
      const expected=width>1030?3:width>700?2:1;
      assert.equal(archive.columns,expected,'archive columns '+width);
      assert.ok(archive.count>=7,'published lessons loaded');
      assert.ok(archive.months>=2,'history across months');
      assert.ok(archive.delta<=3,'tiles should be equal height '+width+': '+JSON.stringify(archive));
      assert.equal(archive.clipped,false,'archive card clipped '+width);
      assert.ok(archive.dates.every((d,i)=>!i||archive.dates[i-1]>=d),'chronological order');
      archiveMeasures.push({width,dark,count:archive.count,delta:archive.delta,columns:archive.columns});
      if((width===390||width===1440)&&!dark)await screenshot('archive-'+width+'-light');
    }
  }
  await visit('index.html',390,false);
  const mobile=await evalJS('(()=>{const menu=document.querySelector("#menuButton");menu.click();const open=document.body.classList.contains("sidebar-open");const expanded=menu.getAttribute("aria-expanded");document.querySelector("#sidebarClose").click();return {open,expanded,closed:!document.body.classList.contains("sidebar-open")}})()');
  assert.deepEqual(mobile,{open:true,expanded:'true',closed:true},'mobile drawer menu');
  await visit('index.html',1440,false);
  const names=await evalJS('(()=>({labels:[...document.querySelectorAll(".atlas-outcome strong")].map(x=>x.textContent),count:document.querySelectorAll(".atlas-ledger b").length,heat:[...document.querySelectorAll(".radial-cell")].every(x=>/^[0-4]$/.test(x.dataset.level))}))()');
  assert.equal(names.count,5,'all five ledger metrics');
  assert.equal(names.heat,true,'all heat cells have real level');
  assert.ok(names.labels.every(s=>!/^ege\d+_/.test(s)),'no internal competency IDs');
  const searchIndex=await evalJS('(()=>{const field=document.getElementById("topicSearch");field.value="тригонометр";field.dispatchEvent(new Event("input",{bubbles:true}));return document.querySelectorAll(".topic-row.is-dimmed").length})()');
  assert.ok(searchIndex>0,'map search still functions');
  await evalJS('(()=>{document.getElementById("topicSearch").value="";document.getElementById("topicSearch").dispatchEvent(new Event("input",{bubbles:true}));document.querySelector(".topic-row").click();})()');
  assert.equal(await evalJS('document.getElementById("topicDialog").open'),true,'map dialog opens');
  await evalJS('document.querySelector("#topicDialog .icon-btn").click()');
  await visit('archive.html',1440,false);
  const found=await evalJS('(()=>{const f=document.querySelector("#archiveSearch");f.value="15.10.26";f.dispatchEvent(new Event("input",{bubbles:true}));return {visible:document.querySelectorAll(".archive-tile:not([hidden])").length,months:document.querySelectorAll(".archive-month:not([hidden])").length}})()');
  assert.deepEqual(found,{visible:1,months:1},'archive search month filtering');
  await visit('index.html',1440,false);
  await evalJS('document.getElementById("themeToggle").click()');
  const darkState=await evalJS('({html:document.documentElement.dataset.theme,body:document.body.dataset.theme})');
  assert.deepEqual(darkState,{html:'dark',body:'dark'},'theme sync');
  await visit('archive.html',1440,true);
  assert.equal(await evalJS('document.body.dataset.theme'),'dark','archive theme');

  // 05 November: verify the new application lesson and the physical-root laboratory.
  for (const width of [390,768,1440]) {
    for (const dark of [false,true]) {
      await visit('05.11.26.html',width,dark);
      const page05=await evalJS('(()=>{const ids=[...document.querySelectorAll("[id]")].map(x=>x.id);return {tasks:document.querySelectorAll("ol.training > li").length,chapters:document.querySelectorAll("main .chapter").length,duplicateIds:ids.length-new Set(ids).size,labLink:[...document.querySelectorAll("a[href]")].some(x=>x.getAttribute("href")==="05.11.26-lab.html"),pdf:[...document.querySelectorAll("a[href]")].some(x=>x.getAttribute("href")==="../pdf_docs/05.11.26.pdf"),step:document.querySelector("#stepCounter").textContent.trim()}})()');
      assert.equal(page05.tasks,10,'05 November: full-length training has ten exercises');
      assert.ok(page05.chapters>=8,'05 November: theory and examples are present');
      assert.equal(page05.duplicateIds,0,'05 November: all anchors unique');
      assert.equal(page05.labLink,true,'05 November: lab is reachable');
      assert.equal(page05.pdf,true,'05 November: linked PDF exists');
      assert.equal(page05.step,'1 / 5','05 November: worked solution starts at first step');
      if((width===390||width===1440)&&!dark)await screenshot('lesson-051126-'+width+'-light');
      await visit('05.11.26-lab.html?mode=tank',width,dark);
      const tank05=await evalJS('(()=>({mode:document.getElementById("modeTitle").textContent,secondDisabled:document.getElementById("secondBoundary").disabled,limit:document.getElementById("timeSlider").max,graph:document.querySelector("#plotObjects path.curve")?.getAttribute("d").length,note:document.getElementById("criticalNote").textContent,back:document.getElementById("backSection").getAttribute("href")}))()');
      assert.equal(tank05.mode,'Высота воды в баке','tank mode selected via deep link');
      assert.equal(tank05.secondDisabled,true,'the nonphysical root cannot be selected');
      assert.equal(tank05.limit,'100','tank ends when physically empty');
      assert.ok(tank05.graph>500,'tank graph is rendered');
      assert.ok(tank05.note.includes('150 с'),'nonphysical root is explained');
      assert.equal(tank05.back,'05.11.26.html#tank','context link returns to correct lesson section');
      if((width===390||width===1440)&&!dark)await screenshot('lab-051126-'+width+'-light');
    }
  }
  await visit('05.11.26.html',1440,false);
  const pageInteraction05=await evalJS('(()=>{const counter=document.getElementById("stepCounter");const before=counter.textContent.trim();document.getElementById("stepNext").click();const after=counter.textContent.trim();document.getElementById("stepAll").click();const all=counter.textContent.trim();document.getElementById("stepReset").click();const reset=counter.textContent.trim();document.getElementById("themeToggle").click();return {before,after,all,reset,theme:document.documentElement.dataset.theme}})()');
  assert.deepEqual(pageInteraction05,{before:'1 / 5',after:'2 / 5',all:'Все 5 шагов',reset:'1 / 5',theme:'dark'},'05 November stepper and theme');
  await visit('05.11.26-lab.html?mode=ball',1440,false);
  const ballChange05=await evalJS('(()=>{const s=document.getElementById("timeSlider");const initial=document.getElementById("currentValue").textContent;s.value="0.5";s.dispatchEvent(new Event("input",{bubbles:true}));const changed=document.getElementById("currentValue").textContent;document.getElementById("firstBoundary").click();const first=s.value;document.getElementById("reset").click();return {initial,changed,first,reset:s.value}})()');
  assert.equal(ballChange05.initial,'1,6 м','initial ball height');
  assert.equal(ballChange05.changed,'4,35 м','graph and reading recalculate when time changes');
  assert.deepEqual({first:ballChange05.first,reset:ballChange05.reset},{first:'0.2',reset:'0'},'lab boundary and reset');
  console.log('JAROSLAV_051126_BROWSER_PASS',JSON.stringify({pageInteraction05,ballChange05}));

  console.log('JAROSLAV_EDITORIAL_QA_PASS',JSON.stringify({mobile,names,found,archiveMeasures}));

  assert.deepEqual(errors,[],'JavaScript errors');assert.deepEqual(bad,[],'HTTP failures');
  console.log('JAROSLAV_1510_BROWSER_PASS',JSON.stringify({lesson,data,edited,tan,crossing,compare,screenshots:fs.readdirSync(artifact).length}));
} finally {
  try{ws?.close()}catch(_){}
  chromeProcess.kill('SIGKILL');server.close();
  try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:8,retryDelay:150})}catch(error){
    if(!['ENOTEMPTY','EBUSY','EPERM'].includes(error.code))throw error;
  }
}

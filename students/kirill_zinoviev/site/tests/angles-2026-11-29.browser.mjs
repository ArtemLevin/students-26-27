import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath,pathToFileURL} from 'node:url';
import vm from 'node:vm';
const site=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=path.resolve(site,'../../..');
const out=process.env.QA_OUT||'/tmp/kirill-angles-qa';
fs.mkdirSync(out,{recursive:true});
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true});
const errors=[];
const watch=page=>{page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});};
const names=['29.11.26.html','29.11.26-lab.html'];
let server;
try{
  for(const name of names){
    const source=fs.readFileSync(path.join(site,name),'utf8');
    for(const [,script] of source.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(script);
    const url=pathToFileURL(path.join(site,name)).href;
    for(const width of [1440,1024,900,768,390,320]){
      const context=await browser.newContext({viewport:{width,height:900}});
      const page=await context.newPage();watch(page);await page.goto(url);
      for(const theme of ['light','dark']){
        if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#theme').click();
        await page.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true));
        const layout=await page.evaluate(()=>{
          const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);
          return {overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth,duplicates:ids.length-new Set(ids).size,
            unlabeled:[...document.querySelectorAll('input,select')].filter(e=>!e.labels.length).length,
            links:[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')),
            brokenAnchors:[...document.querySelectorAll('a[href^="#"]')].filter(a=>!document.getElementById(a.hash.slice(1))).length,
            math:[...document.querySelectorAll('math')].every(e=>e.namespaceURI==='http://www.w3.org/1998/Math/MathML')};
        });
        assert.equal(layout.overflow,false,name+' '+width+'/'+theme);assert.equal(layout.duplicates+layout.unlabeled+layout.brokenAnchors,0);assert.ok(layout.math);
        for(const ref of layout.links){if(!ref.startsWith('#'))assert.ok(fs.existsSync(path.resolve(site,ref.split(/[?#]/)[0])),ref);}
        if([1440,390].includes(width)){
          if(process.env.AXE_SOURCE){
            if(!await page.evaluate(()=>Boolean(window.axe)))await page.addScriptTag({path:process.env.AXE_SOURCE});
            const audit=await page.evaluate(()=>axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
            assert.deepEqual(audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[],name+' '+width+'/'+theme);
          }
          await page.screenshot({path:path.join(out,name+'-'+width+'-'+theme+'.png'),fullPage:true});
        }
      }
      await context.close();
    }
  }
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  const page=await context.newPage();watch(page);
  await page.goto(pathToFileURL(path.join(site,names[0])).href);
  assert.equal(await page.locator('#practice details').count(),10);
  assert.equal(await page.locator('#prev').isDisabled(),true);
  await page.locator('#next').focus();await page.keyboard.press('Enter');
  assert.match(await page.locator('#steptext').innerText(),/2 из 4/);
  await page.locator('#restart').click();assert.match(await page.locator('#steptext').innerText(),/1 из 4/);
  await page.locator('[data-choice=wrong]').first().click();assert.match(await page.locator('#quizFeedback').innerText(),/Не совсем/);
  await page.locator('[data-choice=right]').click();assert.match(await page.locator('#quizFeedback').innerText(),/Верно/);
  await page.locator('#quizReset').click();assert.equal(await page.locator('#quizFeedback').innerText(),'');
  await page.locator('.check').first().check();assert.equal(await page.locator('#count').innerText(),'1 из 4');
  await page.reload();assert.equal(await page.locator('.check:checked').count(),1);
  await page.locator('#clear').click();assert.equal(await page.locator('.check:checked').count(),0);
  await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));assert.equal(await page.locator('details:not([open])').count(),0);
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));assert.equal(await page.locator('details[open]').count(),0);
  await page.locator('a[href="29.11.26-lab.html?pair=alternate"]').click();assert.equal(await page.locator('#pair').inputValue(),'alternate');
  const results=await page.evaluate(()=>{
    const slider=document.getElementById('alpha'),select=document.getElementById('pair');
    const pairs={vertical:[1,3],adjacent:[1,2],corresponding:[1,5],alternate:[3,5],same:[3,6]};
    const failures=[];let cases=0;
    for(let a=45;a<=135;a++){
      slider.value=String(a);slider.dispatchEvent(new Event('input',{bubbles:true}));
      for(const [mode,indices] of Object.entries(pairs)){
        select.value=mode;select.dispatchEvent(new Event('change',{bubbles:true}));
        const sectors=[...document.querySelectorAll('#sectors path')],angle=i=>i%2?a:180-a;
        if(sectors.length!==8||document.querySelectorAll('#numbers text').length!==8)failures.push('count '+a);
        const line=document.getElementById('transversal').getAttribute('d').match(/[-\d.]+(?:e[+-]?\d+)?/gi).map(Number);
        if(Math.abs(Math.atan2(line[1]-line[3],line[2]-line[0])*180/Math.PI-(180-a))>1e-8)failures.push('transversal '+a);
        sectors.forEach((s,j)=>{
          const coords=s.getAttribute('d').match(/[-\d.]+(?:e[+-]?\d+)?/gi).map(Number);
          const [cx,cy,x1,y1,r,, , , ,x2,y2]=coords;
          const dot=((x1-cx)*(x2-cx)+(y1-cy)*(y2-cy))/(r*r);
          const deg=Math.acos(Math.max(-1,Math.min(1,dot)))*180/Math.PI;
          if(Math.abs(deg-angle(j+1))>1e-8)failures.push('sector '+a+'/'+(j+1)+' '+deg);
          if((s.getAttribute('stroke-width')==='2')!==indices.includes(j+1))failures.push('selection '+mode);
        });
        if(!document.getElementById('relation').textContent.includes(angle(indices[0])+'° и '+angle(indices[1])+'°'))failures.push('relation '+a+'/'+mode);
        cases++;
      }
    }
    return {cases,failures};
  });
  assert.equal(results.cases,455);assert.deepEqual(results.failures,[]);
  await page.locator('[data-alpha="90"]').click();assert.match(await page.locator('#discovery').innerText(),/перпендикулярна/);
  await page.locator('#challenge').click();assert.match(await page.locator('#challengeResult').innerText(),/Верно/);
  await page.locator('[data-prediction="60"]').click();assert.match(await page.locator('#prediction').innerText(),/Верно/);
  await page.locator('#reset').click();assert.equal(await page.locator('#alpha').inputValue(),'120');assert.equal(await page.locator('#pair').inputValue(),'vertical');
  await context.close();
  const blocked=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  await blocked.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Blocked','SecurityError')}}));
  const offline=await blocked.newPage();watch(offline);await offline.goto(pathToFileURL(path.join(site,names[0])).href);await offline.locator('#theme').click();await offline.locator('.check').first().check();assert.match(await offline.locator('#count').innerText(),/1 из 4/);await blocked.close();
  server=http.createServer((req,res)=>{
    const target=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
    if(req.url==='/favicon.ico'){res.writeHead(204);res.end();return;}
    if(!target.startsWith(root+path.sep)||!fs.existsSync(target)||!fs.statSync(target).isFile()){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.pdf':'application/pdf'})[path.extname(target)]||'application/octet-stream');
    fs.createReadStream(target).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const cabinet=await browser.newPage({viewport:{width:1440,height:900}});watch(cabinet);
  await cabinet.goto('http://127.0.0.1:'+server.address().port+'/students/kirill_zinoviev/site/index.html');
  await cabinet.locator('#latestLessonCta:not([hidden])').waitFor();
  const {LESSONS}=await import(pathToFileURL(path.join(site,'lesson-registry.js')).href);
  assert.equal(LESSONS.filter(l=>l.href===names[0]).length,1);
  assert.equal(await cabinet.locator('#latestLessonCta').getAttribute('href'),LESSONS[0].href);
  assert.equal(LESSONS[0].href,names[0]);assert.equal(LESSONS[0].outcomes.length,12);
  assert.equal(await cabinet.locator('#latestLabLink').getAttribute('href'),names[1]);assert.equal(await cabinet.locator('#latestLabLink').isVisible(),true);
  await cabinet.screenshot({path:path.join(out,'cabinet.png'),fullPage:true});
  assert.deepEqual(errors,[]);
  console.log('Geometry QA PASS: 24 responsive/theme combinations, 455 model states, lesson and cabinet interactions.');
}finally{
  await browser.close();if(server)await new Promise(resolve=>server.close(resolve));
}

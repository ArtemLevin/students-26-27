import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath, pathToFileURL} from 'node:url';

const site=path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root=path.resolve(site,'../../..');
const file=path.join(site, '28.11.26.html');
const url=pathToFileURL(file).href;
const output=process.env.QA_OUT || '/tmp/kirill-2026-11-28-qa';
fs.mkdirSync(output,{recursive:true});
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE_PATH?{executablePath:process.env.BROWSER_EXECUTABLE_PATH}:{})});
const errors=[];
let responsiveCases=0;
let accessibilityCases=0;
let server;
function watch(page){
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
}
try{
  for(const width of [1440,1024,900,768,390,320]){
    const context=await browser.newContext({viewport:{width,height:900}});
    const page=await context.newPage();watch(page);await page.goto(url);
    for(const theme of ['light','dark']){
      if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#theme').click();
      await page.evaluate(()=>Promise.all(document.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
      assert.equal(await page.locator('#theme').getAttribute('aria-pressed'),String(theme==='dark'));
      // Open all source solutions: long fractions must stay in local scrollers.
      await page.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true));
      const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth,mathCount:document.querySelectorAll('math').length,wideButtons:[...document.querySelectorAll('button')].filter(b=>!b.closest('dialog')).filter(b=>b.getBoundingClientRect().width>window.innerWidth).length}));
      assert.equal(layout.overflow,false,`${width}/${theme}: page overflow`);
      assert.equal(layout.wideButtons,0,`${width}/${theme}: clipped controls`);
      assert.ok(layout.mathCount>60,'Expected native MathML throughout the lesson');
      if(process.env.AXE_SOURCE&&[1440,390].includes(width)){
        if(!await page.evaluate(()=>Boolean(window.axe)))await page.addScriptTag({path:process.env.AXE_SOURCE});
        const audit=await page.evaluate(()=>window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
        assert.deepEqual(audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[],`${width}/${theme}: accessibility violations`);
        accessibilityCases++;
      }
      await page.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=false));
      if([1440,390].includes(width)){
        await page.locator('#cover').scrollIntoViewIfNeeded();
        await page.screenshot({path:path.join(output,`lesson-${width}-${theme}.png`),fullPage:true});
      }
      responsiveCases++;
    }
    await context.close();
  }

  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  const page=await context.newPage();watch(page);await page.goto(url);
  assert.equal(await page.locator('.exercise').count(),10);
  assert.equal(await page.locator('.exercise .answer').count(),10);
  await page.locator('#task-1 summary').first().focus();await page.keyboard.press('Enter');
  assert.equal(await page.locator('#task-1 details').first().evaluate(d=>d.open),true);
  await page.keyboard.press('Enter');
  const sourceAudit=await page.evaluate(()=>{
    const ids=[...document.querySelectorAll('[id]')].map(el=>el.id);
    return {
      duplicateIds:ids.filter((id,i)=>ids.indexOf(id)!==i),
      brokenAnchors:[...document.querySelectorAll('a[href^="#"]')].map(a=>a.hash.slice(1)).filter(id=>!document.getElementById(id)),
      unlabeled:[...document.querySelectorAll('input')].filter(i=>!i.labels.length).length,
      unnamedButtons:[...document.querySelectorAll('button')].filter(b=>!b.textContent.trim()&&!b.getAttribute('aria-label')).length,
      missingAlt:[...document.images].filter(i=>!i.alt.trim()).length,
      rawLatex:/\\(?:frac|cdot|left|right)|\$/.test(document.body.innerText),
      invalidMath:[...document.querySelectorAll('msup,mfrac')].filter(el=>el.children.length!==2).length,
      nativeMath:[...document.querySelectorAll('math')].every(el=>el.namespaceURI==='http://www.w3.org/1998/Math/MathML'),
      groupedPower:[...document.querySelectorAll('#outer-power msup')].some(el=>el.firstElementChild?.localName==='mrow'&&el.firstElementChild.textContent==='(c4)'),
      links:[...document.querySelectorAll('[href],[src]')].flatMap(el=>[el.getAttribute('href'),el.getAttribute('src')].filter(Boolean)),
      touchTargets:[...document.querySelectorAll('button')].filter(b=>!b.closest('dialog')).every(b=>b.getBoundingClientRect().height>=44)
    };
  });
  assert.deepEqual(sourceAudit.duplicateIds,[]);assert.deepEqual(sourceAudit.brokenAnchors,[]);
  assert.equal(sourceAudit.unlabeled+sourceAudit.unnamedButtons+sourceAudit.missingAlt,0);
  assert.equal(sourceAudit.rawLatex,false);assert.equal(sourceAudit.invalidMath,0);
  assert.equal(sourceAudit.nativeMath,true);assert.equal(sourceAudit.groupedPower,true);
  assert.equal(sourceAudit.touchTargets,true);
  for(const ref of sourceAudit.links){
    assert.ok(!/^https?:|^javascript:/i.test(ref),'External or executable resource: '+ref);
    if(ref.startsWith('#')||ref.startsWith('data:'))continue;
    assert.ok(fs.existsSync(path.resolve(site,ref.split(/[?#]/)[0])),'Missing material: '+ref);
  }

  // The complete path through the solution, including its persisted position.
  assert.equal(await page.locator('#steps li:visible').count(),1);
  await page.locator('#next').click();assert.match(await page.locator('#step-state').innerText(),/Шаг 2/);
  assert.equal(await page.locator('#steps [aria-current=step]').count(),1);
  await page.reload();assert.match(await page.locator('#step-state').innerText(),/Шаг 2/);
  await page.locator('#prev').click();assert.equal(await page.locator('#prev').isDisabled(),true);
  await page.locator('#all').click();assert.equal(await page.locator('#steps li:visible').count(),4);
  assert.equal(await page.locator('#next').isDisabled(),true);
  await page.locator('#restart').click();assert.equal(await page.locator('#steps li:visible').count(),1);

  for(const q of await page.locator('.quiz').all()){
    const correct=await q.getAttribute('data-correct');
    await q.locator(`[data-value]:not([data-value="${correct}"])`).first().click();
    assert.match(await q.locator('.feedback').innerText(),/Попробуйте ещё раз/);
    await q.locator(`[data-value="${correct}"]`).click();
    assert.match(await q.locator('.feedback').innerText(),/Верно/);
    assert.equal(await q.locator('[aria-pressed=true]').count(),1);
    assert.ok(await q.locator('.feedback math').count()>0,'Feedback must keep semantic math');
  }
  await page.locator('#reset-quiz').click();assert.equal(await page.locator('.quiz [aria-pressed=true]').count(),0);
  assert.equal(await page.locator('.feedback').allTextContents().then(xs=>xs.join('')), '');
  for(const box of await page.locator('[data-check]').all())await box.check();
  assert.equal(await page.locator('#check-progress').getAttribute('value'),'6');
  await page.reload();assert.equal(await page.locator('[data-check]:checked').count(),6);
  await page.locator('#reset-check').click();assert.equal(await page.locator('[data-check]:checked').count(),0);

  // Keyboard opening, native Escape, explicit close and backdrop all restore focus.
  await page.locator('#open-poster').focus();await page.keyboard.press('Enter');
  assert.equal(await page.locator('#poster-dialog').evaluate(d=>d.open),true);
  await page.keyboard.press('Escape');assert.equal(await page.locator('#open-poster').evaluate(b=>b===document.activeElement),true);
  await page.locator('#open-poster').click();await page.locator('#close-poster').click();
  assert.equal(await page.locator('#poster-dialog').evaluate(d=>d.open),false);
  await page.locator('#open-poster').click();await page.mouse.click(1,1);
  assert.equal(await page.locator('#poster-dialog').evaluate(d=>d.open),false);
  await page.keyboard.press('Tab');await page.locator('#theme').focus();
  const focus=await page.locator('#theme').evaluate(b=>({width:getComputedStyle(b).outlineWidth,style:getComputedStyle(b).outlineStyle}));
  assert.notEqual(focus.style,'none');assert.ok(parseFloat(focus.width)>=2);

  // Browser zoom is equivalent to a smaller CSS viewport and larger device scale.
  for(const zoom of [1,1.25,1.5,2]){
    await page.setViewportSize({width:Math.floor(1440/zoom),height:Math.floor(1000/zoom)});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),false,`Zoom ${zoom}`);
  }
  // Print reveals every solution and then restores disclosure state.
  await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
  assert.equal(await page.locator('details:not([open])').count(),0);
  await page.emulateMedia({media:'print'});
  assert.equal(await page.locator('#steps li:visible').count(),4);
  await page.emulateMedia({media:'screen'});
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  assert.equal(await page.locator('details[open]').count(),0);
  await context.close();

  const blocked=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  await blocked.addInitScript(()=>{
    Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Blocked','SecurityError');}});
  });
  const offline=await blocked.newPage();watch(offline);await offline.goto(url);
  await offline.locator('#next').click();assert.match(await offline.locator('#step-state').innerText(),/Шаг 2/);
  await offline.locator('#theme').click();assert.equal(await offline.locator('html').getAttribute('data-theme'),'dark');
  await offline.locator('[data-check="0"]').check();assert.match(await offline.locator('#check-note').innerText(),/1 из 6/);
  assert.equal(await offline.evaluate(()=>getComputedStyle(document.documentElement).scrollBehavior),'auto');
  await blocked.close();
  // Verify the actual module-based cabinet over HTTP after transactional publication.
  server=http.createServer((req,res)=>{
    const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(pathname==='/favicon.ico'){res.writeHead(204);res.end();return;}
    const target=path.resolve(root,'.'+pathname);
    if(!target.startsWith(root+path.sep)||!fs.existsSync(target)||!fs.statSync(target).isFile()){res.writeHead(404);res.end();return;}
    const mime={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon'};
    res.setHeader('Content-Type',mime[path.extname(target)]||'application/octet-stream');
    fs.createReadStream(target).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const cabinet=await browser.newPage({viewport:{width:1440,height:1000}});watch(cabinet);
  await cabinet.goto(`http://127.0.0.1:${server.address().port}/students/kirill_zinoviev/site/index.html`);
  await cabinet.locator('#latestLessonCta:not([hidden])').waitFor();
  const {LESSONS}=await import(pathToFileURL(path.join(site,'lesson-registry.js')).href);
  const latest=LESSONS[0];
  assert.equal(LESSONS.filter(lesson=>lesson.href==='28.11.26.html').length,1);
  assert.equal(await cabinet.locator('#lesson-title').innerText(),latest.title);
  assert.equal(await cabinet.locator('#latestLessonCta').getAttribute('href'),latest.href);
  assert.equal(await cabinet.locator(`#recentLessons a[href="${latest.href}"]`).count(),1);
  assert.ok(await cabinet.locator('#recentLessons a').count()>1,'Older lessons remain in history');
  assert.equal(await cabinet.locator('#latestLabLink').isVisible(),Boolean(latest.materials?.lab));
  if(latest.materials?.pdf)assert.equal(await cabinet.locator('#latestPdfLink').getAttribute('href'),latest.materials.pdf);
  await cabinet.close();
  assert.deepEqual(errors,[],'Browser runtime errors');
  console.log(`PASS: ${responsiveCases} viewport/theme renders; ${accessibilityCases} axe audits; source MathML and links; stepper, quiz, persistence, dialogs, keyboard focus, print, blocked storage and published cabinet.`);
}finally{await browser.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}}

import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const site=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=path.resolve(site,'../../..');
const basePath='/students/matvey_gorbachev/site/';
const mime={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.pdf':'application/pdf','.tex':'text/plain'};
const server=http.createServer((request,response)=>{
  try{
    const pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
    const file=path.resolve(root,'.'+pathname);
    if(file!==root&&!file.startsWith(root+path.sep)){response.writeHead(403).end();return;}
    const source=fs.statSync(file).isDirectory()?path.join(file,'index.html'):file;
    response.setHeader('Content-Type',(mime[path.extname(source)]||'application/octet-stream')+'; charset=utf-8');
    fs.createReadStream(source).on('error',()=>{if(!response.headersSent)response.writeHead(404);response.end();}).pipe(response);
  }catch(_){response.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const port=server.address().port;
const origin='http://127.0.0.1:'+port+basePath;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
// Expected archive and latest lesson are derived independently from canonical metadata.
const metadataDir=path.join(site,'data','lessons');
const canonicalLessons=fs.readdirSync(metadataDir).filter(name=>name.endsWith('.lesson.json')).map(name=>JSON.parse(fs.readFileSync(path.join(metadataDir,name),'utf8'))).sort((a,b)=>b.date.localeCompare(a.date));
const expectedLatest=canonicalLessons[0],expectedMonths=new Set(canonicalLessons.map(item=>item.date.slice(0,7))).size;
const resolutions=[[1440,900],[1024,768],[768,1024],[390,844],[360,800]];
const artifactDir=path.join(root,'.matvey-browser-qa');
fs.mkdirSync(artifactDir,{recursive:true});
let completed=0;
try{
 for(const [width,height] of resolutions){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
  const failures=[];
  page.on('pageerror',error=>failures.push(error.message));
  page.on('console',message=>{if(message.type()==='error')failures.push(message.text());});
  page.on('response',response=>{if(response.status()>=400&&response.url().startsWith(origin))failures.push('HTTP '+response.status()+' '+response.url());});
  await page.goto(origin+'index.html',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>document.querySelectorAll('#competencyMap .radial-cell').length>0,{timeout:15000});
  const basic=await page.evaluate(()=>({
    width:document.documentElement.scrollWidth,viewport:window.innerWidth,
    total:document.getElementById('totalCount').textContent.trim(),
    confidence:document.getElementById('confidentCount').textContent.trim(),
    map:document.querySelectorAll('#competencyMap .radial-cell').length,
    focus:Boolean(document.getElementById('focusCard').textContent.trim()),
    lesson:document.getElementById('lesson-title').textContent.trim()
  }));
  assert.ok(basic.width<=basic.viewport+2,'main overflow at '+width+': '+JSON.stringify(basic));
  assert.ok(Number(basic.total)>0,'stats missing '+width);
  assert.ok(basic.map>200,'competency map not populated '+width);
  assert.equal(await page.locator('#competencyMap').getAttribute('role'),'group','interactive map should expose child buttons to assistive technology');
  assert.equal(await page.locator('#competencyMap .radial-cell').first().getAttribute('role'),'button','map cell accessibility semantics');
  assert.ok(basic.focus,'focus control missing '+width);
  assert.equal(basic.lesson,expectedLatest.title,'latest lesson wrong '+width);
  assert.equal(await page.locator('#latestLessonCta').getAttribute('href'),expectedLatest.materials.html,'latest lesson link '+width);
  if(width===1440){
    const legacyToggle=page.locator('[data-heatmap-legacy-toggle]');
    if(await page.locator('script[data-heatmap-version="2"]').count()){
      await page.waitForFunction(()=>document.querySelector('atlas-learning-coverage')?.dataset.status==='ready');
      await legacyToggle.click();
    }
    const cell=page.locator('#competencyMap .radial-cell').first();
    await cell.focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#topicDialog').evaluate(d=>d.open),true,'competency dialog did not open');
    await page.locator('#dialogClose').click();
    assert.equal(await page.locator('#topicDialog').evaluate(d=>d.open),false,'competency dialog did not close');
    const financeCell=page.locator('#competencyMap .radial-cell[data-id="finance_11"]');
    assert.equal(await financeCell.getAttribute('data-level'),'0','evidence cannot raise mastery automatically');
    await financeCell.focus();
    await page.keyboard.press('Enter');
    const financeHistory=await page.locator('#dialogHistory').innerText();
    assert.ok(financeHistory.includes('18.10.26'),'18 Oct finance evidence missing');
    assert.ok(financeHistory.includes('22.10.26'),'22 Oct finance evidence missing');
    assert.equal(await page.locator('#dialogLevel').innerText().then(x=>x.trim().startsWith('0 / 4')),true,'lesson history must preserve diagnostic level');
    await page.locator('#dialogClose').click();
    const derivCell=page.locator('#competencyMap .radial-cell[data-id="calculus_12"]');
    await derivCell.focus();await page.keyboard.press('Enter');
    const derivHistory=await page.locator('#dialogHistory').innerText();
    assert.ok(derivHistory.includes('25.10.26'),'25 October derivative evidence absent from live map dialog');
    assert.equal(await page.locator('#dialogHistory a[href="25.10.26.html#extrema"]').count(),1,'derivative evidence must link to the correct section');
    assert.ok(derivHistory.includes('26.11.26'),'26 November derivative evidence missing');
    assert.equal(await page.locator('#dialogHistory a[href="26.11.26.html#extrema"]').count(),1,'26 November evidence link');
    assert.ok(derivHistory.includes('29.11.26'),'29 November derivative evidence missing');
    assert.equal(await page.locator('#dialogHistory a[href="29.11.26.html#extrema"]').count(),1,'29 November evidence link');
    assert.ok(derivHistory.includes('03.12.26'),'3 December derivative evidence missing');
    assert.equal(await page.locator('#dialogHistory a[href="03.12.26.html#extrema"]').count(),1,'3 December evidence link');
    await page.locator('#dialogClose').click();
    const repeatFilter=page.locator('.filter[data-filter="repeat"]');
    await repeatFilter.click();
    assert.equal(await repeatFilter.getAttribute('aria-pressed'),'true','repeat filter not selected');
    await page.locator('.filter[data-filter="all"]').click();
    if(await legacyToggle.count())await legacyToggle.click();
  }
  if(width<=760){
    // The original mobile menu and theme controls belong to the classic cabinet.
    await page.locator('atlas-student-home footer a[href="?classic=1"]').click();
    await page.waitForURL('**/index.html?classic=1');
    const button=page.locator('#menuButton');await button.click();
    assert.equal(await button.getAttribute('aria-expanded'),'true','menu did not open '+width);
    await page.waitForTimeout(280); // Respect the CSS transition before inspecting visibility.
    const navState=await page.locator('#primaryNav').evaluate(el=>{
      const cs=getComputedStyle(el),box=el.getBoundingClientRect();
      return {display:cs.display,visibility:cs.visibility,transform:cs.transform,
        left:box.left,right:box.right,bodyOpen:document.body.classList.contains('nav-open')};
    });
    assert.ok(await page.locator('#primaryNav').isVisible(),'mobile nav hidden '+width+': '+JSON.stringify(navState));
    await page.keyboard.press('Escape');
    assert.equal(await button.getAttribute('aria-expanded'),'false','menu did not close '+width);
  }
  if(width===390){
    await page.locator('#themeToggle').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark','theme toggle did not work');
  }
  // The modal and keyboard checks move focus down the long page.
  // Restore the genuine initial viewport before taking full-page screenshots.
  await page.evaluate(()=>{document.activeElement?.blur?.();window.scrollTo(0,0);});
  await page.waitForTimeout(80);
  await page.screenshot({path:path.join(artifactDir,'index-'+width+'.png'),fullPage:true});
  await page.goto(origin+'archive.html',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>document.querySelectorAll('.archive-tile').length>=9,{timeout:15000});
  await page.waitForTimeout(200);
  const archive=await page.evaluate(()=>{
    const tiles=[...document.querySelectorAll('.archive-tile')];
    const visible=tiles.filter(t=>!t.hidden);
    return {width:document.documentElement.scrollWidth,viewport:window.innerWidth,
      counts:tiles.length,months:document.querySelectorAll('.archive-month').length,
      heights:visible.map(t=>Math.round(t.getBoundingClientRect().height)),
      clipped:visible.filter(t=>t.scrollHeight>t.clientHeight+3).length,
      titles:visible.filter(t=>t.querySelector('.archive-tile-title').scrollHeight>t.querySelector('.archive-tile-title').clientHeight+2).length};
  });
  assert.ok(archive.width<=archive.viewport+2,'archive overflow '+width+': '+JSON.stringify(archive));
  assert.equal(archive.counts,canonicalLessons.length,'archive lesson count '+width);
  assert.equal(archive.months,expectedMonths,'archive month groups '+width);
  assert.ok(Math.max(...archive.heights)-Math.min(...archive.heights)<=2,'unequal tiles '+width+': '+JSON.stringify(archive.heights));
  assert.equal(archive.clipped,0,'clipped archive card '+width);
  assert.equal(archive.titles,0,'clipped archive title '+width);
  if(width===390){assert.equal(await page.locator('body').getAttribute('data-theme'),null,'archive theme not retained');}
  await page.locator('#archiveSearch').fill('вклады');
  assert.equal(await page.locator('.archive-tile:visible').count(),2,'archive search failed '+width);
  await page.locator('#archiveSearch').fill('');
  assert.equal(await page.locator('.archive-tile:visible').count(),canonicalLessons.length,'archive reset failed '+width);
  await page.screenshot({path:path.join(artifactDir,'archive-'+width+'.png'),fullPage:true});
  await page.goto(origin+'18.10.26.html',{waitUntil:'networkidle'});
  await page.locator('.poster img').scrollIntoViewIfNeeded();
  await page.locator('.poster img').evaluate(image=>image.decode());
  const lessonState=await page.evaluate(()=>({
    width:document.documentElement.scrollWidth,
    viewport:window.innerWidth,
    title:document.querySelector('h1')?.textContent.trim(),
    tasks:document.querySelectorAll('.tasks li').length,
    poster:document.querySelector('.poster img')?.complete && document.querySelector('.poster img')?.naturalWidth>0
  }));
  assert.ok(lessonState.width<=lessonState.viewport+2,'new lesson overflow '+width+': '+JSON.stringify(lessonState));
  assert.equal(lessonState.title,'Кредитные платежи','new lesson title '+width);
  assert.equal(lessonState.tasks,10,'new lesson task count '+width);
  assert.ok(lessonState.poster,'new lesson poster missing '+width);
  await page.locator('.answers summary').click();
  assert.equal(await page.locator('.answers li').count(),10,'new lesson answer count '+width);

  await page.goto(origin+'18.10.26-lab.html?mode=compare',{waitUntil:'networkidle'});
  assert.equal(await page.locator('[data-mode="compare"]').getAttribute('aria-pressed'),'true','lab deep link '+width);
  assert.equal(await page.locator('#scheduleBody tr').count(),4,'lab initial schedule '+width);
  await page.locator('[data-preset="annuity"]').click();
  assert.equal(await page.locator('#scheduleBody tr').count(),3,'lab annuity schedule '+width);
  assert.ok((await page.locator('#total').textContent()).includes('399'), 'lab annuity total '+width);
  await page.locator('[data-preset="mixed"]').click();
  assert.equal(await page.locator('#rateTwoValue').textContent(),'15%','lab variable-rate scenario '+width);
  assert.equal(await page.locator('#scheduleBody tr').count(),4,'lab variable-rate schedule '+width);
  await page.locator('#swap').click();
  assert.equal(await page.locator('[data-mode="compare"]').getAttribute('aria-pressed'),'true','lab comparison '+width);
  const labSize=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));
  assert.ok(labSize.width<=labSize.viewport+2,'lab overflow '+width+': '+JSON.stringify(labSize));
  if(width===390){
    await page.locator('#theme').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark','lab dark theme toggle');
  }

  // The latest published lesson has its own responsive and interactive smoke tests.
  await page.goto(origin+'22.10.26.html',{waitUntil:'networkidle'});
  await page.locator('.book img').scrollIntoViewIfNeeded();
  await page.locator('.book img').evaluate(image=>image.decode());
  const latestLesson=await page.evaluate(()=>({
    width:document.documentElement.scrollWidth,viewport:innerWidth,
    title:document.querySelector('h1')?.textContent.trim(),
    tasks:document.querySelectorAll('.tasks li').length,
    image:document.querySelector('.book img')?.naturalWidth>0
  }));
  if(latestLesson.width>latestLesson.viewport+2){const offenders=await page.evaluate(()=>[...document.querySelectorAll('main *')].filter(el=>{const b=el.getBoundingClientRect();return b.right>innerWidth+2&&getComputedStyle(el).overflowX!=='auto'&&getComputedStyle(el).overflowX!=='scroll';}).slice(0,8).map(el=>({tag:el.tagName,cls:el.className?.baseVal??el.className,text:(el.textContent||'').slice(0,55),right:Math.round(el.getBoundingClientRect().right)})));assert.fail('22 Oct lesson overflow '+width+': '+JSON.stringify({...latestLesson,offenders}));}
  assert.equal(latestLesson.title,'Как устроен платёж','22 Oct lesson title '+width);
  assert.equal(latestLesson.tasks,10,'22 Oct task count '+width);
  const mathStats=await page.evaluate(()=>({
    count:document.querySelectorAll('#models math,#annuity math,#deposit math,#diff math,#model math,#constraints math,#mixed math,#practice math').length,
    fraction:document.querySelectorAll('math mfrac').length,
    indexed:document.querySelectorAll('math msub').length,
    power:document.querySelectorAll('math msup').length,
    invalid:[...document.querySelectorAll('math')].filter(el=>el.namespaceURI!=='http://www.w3.org/1998/Math/MathML').length,
    cell:document.querySelectorAll('.ledger td math').length,
    practice:document.querySelectorAll('.tasks math').length,
    question:document.querySelector('.equation math[display="block"]')?.textContent
  }));
  assert.ok(mathStats.count>=130,'MathML lesson coverage '+width+': '+JSON.stringify(mathStats));
  assert.ok(mathStats.fraction>=5&&mathStats.indexed>=10&&mathStats.power>=5,'MathML semantic structures '+width);
  assert.equal(mathStats.invalid,0,'MathML must be browser-native '+width);
  assert.ok(mathStats.cell>=18&&mathStats.practice>=30,'MathML table and exercises '+width);

  assert.ok(latestLesson.image,'22 Oct poster missing '+width);
  if(width===390)assert.equal(await page.locator('html').getAttribute('data-theme'),'dark','new lesson does not inherit cabinet theme');
  if(width===1440||width===390){
    await page.screenshot({path:path.join(artifactDir,'lesson-22-'+width+'.png'),fullPage:true});
    await page.locator('#themeToggle').click();
    await page.screenshot({path:path.join(artifactDir,'lesson-22-alternate-theme-'+width+'.png'),fullPage:true});
    await page.locator('#themeToggle').click();
  }
  await page.locator('.answers summary').click();
  assert.equal(await page.locator('.answers li').count(),10,'22 Oct answer count '+width);
  await page.goto(origin+'22.10.26-lab.html?mode=arbitrary',{waitUntil:'networkidle'});
  assert.equal(await page.locator('[data-mode="arbitrary"]').getAttribute('aria-pressed'),'true','new lab default mode '+width);
  assert.equal(await page.locator('#rows tr').count(),3,'new lab arbitrary schedule '+width);
  const mathDynamic=await page.evaluate(()=>({
    fields:document.querySelectorAll('#principalOut math,#rateOut math,#retentionOut math').length,
    totals:document.querySelectorAll('#total math,#overpay math,#overpayPct math').length,
    rows:document.querySelectorAll('#rows td math').length,
    graph:document.querySelectorAll('#graph .amount math').length,
    invalid:[...document.querySelectorAll('math')].filter(el=>el.namespaceURI!=='http://www.w3.org/1998/Math/MathML').length
  }));
  assert.ok(mathDynamic.fields>=3&&mathDynamic.totals>=3,'MathML missing from dynamic lab metrics '+width);
  assert.ok(mathDynamic.rows>=18&&mathDynamic.graph>=3,'MathML missing from updated lab table or chart '+width);
  assert.equal(mathDynamic.invalid,0,'MathML dynamic nodes must use the MathML namespace '+width);

  assert.ok((await page.locator('#total').textContent()).includes('969'),'new lab reference total '+width);
  if(width===390)assert.equal(await page.locator('html').getAttribute('data-theme'),'dark','new lab does not inherit cabinet theme');
  for(const value of ['300','1200','750']){
    await page.locator('#principal').evaluate((el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},value);
    const data=await page.locator('#rows tr').count();
    assert.equal(data,3,'arbitrary schedule missing at principal '+value+' / '+width);
    const pay=await page.locator('#total').textContent();
    assert.ok(!pay.includes('NaN')&&!pay.includes('Infinity'),'invalid payment at principal '+value+' / '+width);
  }
  await page.emulateMedia({media:'print'});
  assert.equal(await page.locator('.controls').evaluate(el=>getComputedStyle(el).display),'none','lab print controls must be hidden '+width);
  await page.emulateMedia({media:'screen'});
  if(width===1440||width===390)await page.screenshot({path:path.join(artifactDir,'lab-22-'+width+'.png'),fullPage:true});
  await page.locator('#snapshot').click();
  await page.locator('#rate').evaluate(el=>{el.value='15';el.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.ok((await page.locator('#comparison').textContent()).includes('Изменение'),'new lab compare state '+width);
  await page.locator('[data-mode="limits"]').click();
  assert.equal(await page.locator('#rows tr').count(),3,'new lab limits schedule '+width);
  assert.ok(await page.locator('#principalUnit math').count()>=1,'limits variable S should use MathML '+width);
  assert.ok(await page.locator('#insightHead math').count()>=1,'limits heading should use MathML '+width);
  assert.ok(await page.locator('#tableCaption math').count()>=1,'schedule caption should use MathML '+width);
  assert.ok((await page.locator('#insightText').textContent()).includes('каждый < 5: да'),'new lab limits baseline '+width);
  await page.locator('#principal').evaluate(el=>{el.value='10';el.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.ok((await page.locator('#insightText').textContent()).includes('каждый < 5: нет'),'new lab limits threshold '+width);
  await page.locator('[data-mode="mixed"]').click();
  assert.ok(await page.locator('#rows td math').count()>=18,'MathML must regenerate on mode change '+width);

  assert.equal(await page.locator('#rows tr').count(),5,'new lab mixed schedule '+width);
  assert.ok((await page.locator('#insightText').textContent()).includes('2,16'),'new lab mixed calculation '+width);
  const newLabSize=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));
  assert.ok(newLabSize.width<=newLabSize.viewport+2,'22 Oct lab overflow '+width+': '+JSON.stringify(newLabSize));
  // The 25 October derivative lesson and lab extend, rather than replace, 22 October materials.
  await page.goto(origin+'25.10.26.html',{waitUntil:'networkidle'});
  await page.locator('.book img').scrollIntoViewIfNeeded();
  await page.locator('.book img').evaluate(image=>image.decode());
  const lesson25=await page.evaluate(()=>({
    width:document.documentElement.scrollWidth,viewport:innerWidth,
    title:document.querySelector('h1')?.textContent.trim(),
    inputs:document.querySelectorAll('.answer-field').length,
    graphs:document.querySelectorAll('.graph svg .curve').length,
    poster:document.querySelector('.book img')?.naturalWidth>0
  }));
  assert.ok(lesson25.width<=lesson25.viewport+2,'25 Oct lesson overflow '+width+': '+JSON.stringify(lesson25));
  assert.equal(lesson25.title,'Производная и графики','25 Oct lesson title '+width);
  assert.equal(lesson25.inputs,10,'25 Oct practice inputs '+width);
  assert.ok(lesson25.graphs>=4,'25 Oct graphs missing '+width);
  assert.ok(lesson25.poster,'25 Oct poster missing '+width);
  await page.locator('#ans1').fill('1');
  await page.locator('#ans3').fill('-1');
  await page.locator('#checkAnswers').click();
  assert.ok((await page.locator('#checkFeedback').textContent()).includes('Верно: 2 из 10'),'25 Oct answer checking '+width);
  if(width===1440||width===390){
    const before=await page.locator('html').getAttribute('data-theme');
    await page.screenshot({path:path.join(artifactDir,'lesson-25-'+width+'.png'),fullPage:true});
    await page.locator('#themeToggle').click();
    assert.notEqual(await page.locator('html').getAttribute('data-theme'),before,'25 Oct theme toggle '+width);
    await page.screenshot({path:path.join(artifactDir,'lesson-25-other-theme-'+width+'.png'),fullPage:true});
    await page.locator('#themeToggle').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),before,'25 Oct theme restore '+width);
  }
  await page.goto(origin+'25.10.26-lab.html?scenario=zero',{waitUntil:'networkidle'});
  assert.equal(await page.locator('#valA').textContent(),'0','25 Oct lab deep link '+width);
  assert.ok((await page.locator('#conclusion').textContent()).includes('Экстремума нет'),'stationary point without extremum '+width);
  await page.locator('#scenario').selectOption('minus');
  assert.equal(await page.locator('#valA').textContent(),'-1','25 Oct all-increasing scenario '+width);
  await page.locator('#scenario').selectOption('one');
  await page.locator('#paramA').evaluate(el=>{el.value='0.1';el.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.ok((await page.locator('#conclusion').textContent()).includes('√(0,1)'),'non-square a must show exact radical '+width);
  assert.ok((await page.locator('#intervals').textContent()).includes('√(0,1)'),'interval endpoints must stay exact '+width);
  await page.locator('#paramA').evaluate(el=>{el.value='2';el.dispatchEvent(new Event('input',{bubbles:true}));});
  const visual=await page.locator('#plotF path.ghost').evaluate(path=>{
    const values=Array.from(path.getAttribute('d').matchAll(/[ML](-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g),m=>Number(m[2]));
    return {total:values.length,min:Math.min(...values),max:Math.max(...values)};
  });
  assert.ok(visual.total>200&&visual.min>=0&&visual.max<=240,'comparison curve clips in SVG '+width+': '+JSON.stringify(visual));
  for(const value of ['-2','0','2']){await page.locator('#paramA').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},value);assert.ok(!(await page.locator('#readD').textContent()).includes('NaN'),'derivative range '+width);}
  for(const value of ['-4','0','4']){await page.locator('#paramC').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},value);assert.ok(!(await page.locator('#readF').textContent()).includes('NaN'),'function range '+width);}
  for(const value of ['-3','0','3']){await page.locator('#probeX').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},value);assert.ok(!(await page.locator('#readF').textContent()).includes('NaN'),'probe range '+width);}
  await page.locator('#reset').click();
  assert.equal(await page.locator('#valA').textContent(),'1','lab reset a '+width);
  assert.equal(await page.locator('#valC').textContent(),'0','lab reset c '+width);
  const derivativeBefore=await page.locator('#readD').textContent();
  await page.locator('#paramC').evaluate(el=>{el.value='2';el.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await page.locator('#readD').textContent(),derivativeBefore,'vertical shift changed derivative '+width);
  assert.equal(await page.locator('#readF').textContent(),'2','vertical shift did not move f '+width);
  assert.equal(await page.locator('#plotD path.deriv').count(),1,'25 Oct derivative plot missing '+width);
  const lab25=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));
  assert.ok(lab25.width<=lab25.viewport+2,'25 Oct lab overflow '+width+': '+JSON.stringify(lab25));
  await page.emulateMedia({media:'print'});
  assert.equal(await page.locator('.controls').evaluate(el=>getComputedStyle(el).display),'none','25 Oct laboratory print hides controls '+width);
  await page.emulateMedia({media:'screen'});
  if(width===1440||width===390){
    const before=await page.locator('html').getAttribute('data-theme');
    await page.screenshot({path:path.join(artifactDir,'lab-25-'+width+'.png'),fullPage:true});
    await page.locator('#themeToggle').click();
    assert.notEqual(await page.locator('html').getAttribute('data-theme'),before,'25 Oct lab theme toggle '+width);
    await page.screenshot({path:path.join(artifactDir,'lab-25-other-theme-'+width+'.png'),fullPage:true});
    await page.locator('#themeToggle').click();
  }
  assert.deepEqual(failures,[],'browser console/page errors '+width+': '+failures.join('; '));
  // New 1 November derivative/tangent lesson: source-driven tasks and interactive controls.
  await page.goto(origin+'01.11.26.html',{waitUntil:'networkidle'});
  const novelLesson=await page.evaluate(()=>({
    title:document.querySelector('h1')?.textContent.replace(/\\s+/g,' ').trim(),
    width:document.documentElement.scrollWidth,
    viewport:innerWidth,
    tasks:document.querySelectorAll('.tasks li').length
  }));
  assert.ok(novelLesson.title.includes('Производная'),'1 Nov lesson title '+width);
  assert.equal(novelLesson.tasks,10,'1 Nov source exercise count '+width);
  assert.ok(novelLesson.width<=novelLesson.viewport+2,'1 Nov lesson overflow '+width);
  await page.locator('#stepForward').click();
  assert.equal(await page.locator('#stepCount').textContent(),'2 из 4','stepper next '+width);
  await page.locator('#stepAll').click();
  assert.equal(await page.locator('#stepCount').textContent(),'Все 4 шага','stepper reveal '+width);
  await page.locator('#practice details summary').click();
  assert.equal(await page.locator('#practice .answers li').count(),10,'1 Nov answer key count '+width);
  await page.goto(origin+'01.11.26-lab.html#explorer',{waitUntil:'networkidle'});
  await page.locator('[data-x="-2"]').click();
  assert.equal(await page.locator('#slope').textContent(),'0','horizontal tangent slope '+width);
  await page.locator('[data-x="-3"]').click();
  assert.equal(await page.locator('#slope').textContent(),'−2','negative tangent slope '+width);
  await page.locator('[data-x="0"]').click();
  assert.equal(await page.locator('#slope').textContent(),'4','positive tangent slope '+width);
  const novelLab=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));
  assert.ok(novelLab.width<=novelLab.viewport+2,'1 Nov lab overflow '+width);

  // The 5 November analytical derivative lesson and laboratory.
  await page.goto(origin+'05.11.26.html',{waitUntil:'networkidle'});
  const lesson05=await page.evaluate(()=>({
    width:document.documentElement.scrollWidth,
    viewport:innerWidth,
    title:document.querySelector('h1')?.textContent.replace(/\s+/g,' ').trim(),
    tasks:document.querySelectorAll('#practice .tasks li').length,
    answers:document.querySelectorAll('#practice details').length,
    math:[...document.querySelectorAll('math')].length,
    nativeMath:[...document.querySelectorAll('math')].every(m=>m.namespaceURI==='http://www.w3.org/1998/Math/MathML')
  }));
  assert.ok(lesson05.width<=lesson05.viewport+2,'5 Nov lesson viewport overflow '+width+': '+JSON.stringify(lesson05));
  assert.ok(lesson05.title.includes('производной'),'5 Nov lesson title '+width);
  assert.equal(lesson05.tasks,10,'5 Nov tasks must match PDF '+width);
  assert.equal(lesson05.answers,10,'5 Nov answer key count '+width);
  assert.ok(lesson05.math>=12&&lesson05.nativeMath,'5 Nov MathML semantics '+width);
  await page.locator('#stepForward').click();
  assert.equal(await page.locator('#stepCount').textContent(),'2 из 4','5 Nov chain stepper '+width);
  await page.locator('#stepAll').click();
  assert.equal(await page.locator('#stepCount').textContent(),'Все шаги','5 Nov show-all '+width);
  await page.locator('#practice details').first().locator('summary').click();
  assert.ok((await page.locator('#practice details').first().innerText()).includes('28x³'),'5 Nov first answer '+width);
  if(width===1440||width===390)await page.screenshot({path:path.join(artifactDir,'lesson-05-'+width+'.png'),fullPage:true});

  await page.goto(origin+'05.11.26-lab.html#quadratic',{waitUntil:'networkidle'});
  assert.equal(await page.locator('[data-mode="quadratic"]').getAttribute('aria-pressed'),'true','5 Nov lab deep link '+width);
  assert.equal(await page.locator('#derivValue').textContent(),'0','5 Nov parabola stationary derivative '+width);
  await page.locator('#slider').evaluate(el=>{el.value='-1';el.dispatchEvent(new Event('input',{bubbles:true}))});
  assert.equal(await page.locator('#derivValue').textContent(),'−3','5 Nov parabola derivative at -1 '+width);
  assert.equal(await page.locator('#trendValue').textContent(),'Функция убывает','5 Nov parabola sign '+width);
  await page.locator('[data-mode="cubic"]').click();
  assert.equal(await page.locator('#modelName').textContent(),'Кубическая функция','5 Nov cubic mode '+width);
  assert.equal(await page.locator('#derivValue').textContent(),'0','5 Nov cubic stationary point '+width);
  await page.locator('#slider').evaluate(el=>{el.value='0';el.dispatchEvent(new Event('input',{bubbles:true}))});
  assert.equal(await page.locator('#signValue').textContent(),'−','5 Nov cubic middle interval sign '+width);
  await page.locator('[data-mode="rational"]').click();
  await page.locator('#slider').evaluate(el=>{el.value='2';el.dispatchEvent(new Event('input',{bubbles:true}))});
  assert.equal(await page.locator('#fnValue').textContent(),'не определено','5 Nov rational OДЗ '+width);
  assert.equal(await page.locator('#trendValue').textContent(),'Точка исключена из ОДЗ','5 Nov rational excluded status '+width);
  await page.locator('#slider').evaluate(el=>{el.value='-3';el.dispatchEvent(new Event('input',{bubbles:true}))});
  assert.equal(await page.locator('#signValue').textContent(),'+','5 Nov rational derivative sign '+width);
  const lab05=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,curves:document.querySelectorAll('#curveLayer path').length}));
  if(lab05.width>lab05.viewport+2){
    const offenders=await page.evaluate(()=>[...document.querySelectorAll('body *')]
      .filter(el=>{const box=el.getBoundingClientRect(),style=getComputedStyle(el);
        return box.right>innerWidth+2&&style.overflowX!=='auto'&&style.overflowX!=='scroll';})
      .slice(0,12).map(el=>({tag:el.tagName,cls:el.className?.baseVal??el.className,
        id:el.id,right:Math.round(el.getBoundingClientRect().right),text:(el.textContent||'').slice(0,55)})));
    assert.fail('5 Nov lab overflow '+width+': '+JSON.stringify({...lab05,offenders}));
  }
  assert.ok(lab05.curves>=3,'5 Nov rational plot must separate branches '+width);
  if(width===1440||width===390)await page.screenshot({path:path.join(artifactDir,'lab-05-'+width+'.png'),fullPage:true});

  // 12 November optimization: new lesson content, mathematical interactions, and both laboratory modes.
  await page.goto(origin+'12.11.26.html',{waitUntil:'networkidle'});
  const lesson12=await page.evaluate(()=>({
    width:document.documentElement.scrollWidth,viewport:innerWidth,
    title:document.querySelector('h1')?.textContent.trim(),
    tasks:document.querySelectorAll('#practice details.task').length,
    answers:document.querySelectorAll('#answers .answer-list details').length,
    math:document.querySelectorAll('math').length,
    nativeMath:[...document.querySelectorAll('math')].every(x=>x.namespaceURI==='http://www.w3.org/1998/Math/MathML')
  }));
  assert.ok(lesson12.width<=lesson12.viewport+2,'12 Nov lesson overflow '+width+': '+JSON.stringify(lesson12));
  assert.ok(lesson12.title.includes('Оптимизация'),'12 Nov lesson title '+width);
  assert.equal(lesson12.tasks,10,'12 Nov training count '+width);
  assert.equal(lesson12.answers,10,'12 Nov answer count '+width);
  assert.ok(lesson12.math>=25&&lesson12.nativeMath,'12 Nov MathML semantics '+width);
  await page.locator('#wave-stepper [data-step-action="next"]').click();
  assert.equal(await page.locator('#wave-progress').textContent(),'Шаг 2 из 5','12 Nov stepper '+width);
  await page.locator('#wave-stepper [data-step-action="all"]').click();
  assert.equal(await page.locator('#wave-all article').count(),5,'12 Nov all steps '+width);
  await page.locator('#quiz input[name="q1"][value="yes"]').check();
  await page.locator('#quiz input[name="q2"][value="yes"]').check();
  await page.locator('#quiz input[name="q3"][value="yes"]').check();
  await page.locator('#quiz button[type="submit"]').click();
  assert.ok((await page.locator('#quiz-feedback').textContent()).includes('верны'),'12 Nov quiz '+width);
  if(width===1440||width===390)await page.screenshot({path:path.join(artifactDir,'lesson-12-'+width+'.png'),fullPage:true});
  await page.goto(origin+'12.11.26-lab.html#circuit',{waitUntil:'networkidle'});
  assert.equal(await page.locator('[data-mode="circuit"]').getAttribute('aria-pressed'),'true','12 Nov lab deep link '+width);
  await page.locator('#scenario').selectOption('circuit9');
  assert.equal(await page.locator('#starMetric').textContent(),'Нет конечной точки','12 Nov no finite max '+width);
  await page.locator('[data-mode="wave"]').click();
  assert.equal(await page.locator('#nControl').isVisible(),true,'12 Nov variable n '+width);
  await page.locator('#nSlider').evaluate(el=>{el.value='0.4';el.dispatchEvent(new Event('input',{bubbles:true}))});
  assert.equal(await page.locator('#nOut').textContent(),'0,4','12 Nov n slider '+width);
  assert.ok(await page.locator('#graphLayers path').count()>=1,'12 Nov plot missing '+width);
  const lab12=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));
  assert.ok(lab12.width<=lab12.viewport+2,'12 Nov lab overflow '+width+': '+JSON.stringify(lab12));
  if(width===1440||width===390)await page.screenshot({path:path.join(artifactDir,'lab-12-'+width+'.png'),fullPage:true});

  // 19 November: coordinate stereometry, fixed-source examples and progress.
  await page.goto(origin+'19.11.26.html',{waitUntil:'networkidle'});
  const lesson19=await page.evaluate(()=>({
    width:document.documentElement.scrollWidth,viewport:innerWidth,
    title:document.querySelector('h1')?.textContent.trim(),
    tasks:document.querySelectorAll('#practice article.exercise').length,
    math:[...document.querySelectorAll('math')].every(el=>el.namespaceURI==='http://www.w3.org/1998/Math/MathML')
  }));
  assert.ok(lesson19.width<=lesson19.viewport+2,'19 Nov lesson overflow '+width+': '+JSON.stringify(lesson19));
  assert.equal(lesson19.title,'Плоскость в координатах','19 Nov lesson heading '+width);
  assert.equal(lesson19.tasks,10,'19 Nov source task count '+width);
  assert.ok(lesson19.math,'19 Nov native MathML '+width);
  await page.locator('[data-plane="beta"]').click();
  assert.equal(await page.locator('[data-plane="beta"]').getAttribute('aria-pressed'),'true','19 Nov cube selection '+width);
  assert.equal(await page.locator('#planeEquation').textContent(),'x + y − z − 1 = 0','19 Nov beta equation '+width);
  assert.notEqual(await page.locator('#faceBeta').evaluate(el=>getComputedStyle(el).display),'none','19 Nov beta face visible '+width);
  assert.equal(await page.locator('#faceAlpha').evaluate(el=>getComputedStyle(el).display),'none','19 Nov alpha face hidden '+width);
  await page.locator('#nextStep').click();
  assert.equal(await page.locator('#stepStatus').textContent(),'2 / 4','19 Nov stepper next '+width);
  await page.locator('#checklist input').first().check();
  assert.ok((await page.locator('#progressText').textContent()).includes('1 из 6'),'19 Nov progress '+width);
  await page.locator('#practice article.exercise').first().locator('summary').click();
  assert.ok((await page.locator('#practice article.exercise').first().textContent()).includes('M(6; 0; 3)'),'19 Nov source answer '+width);
  if(width===390){
    await page.locator('#theme').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark','19 Nov theme toggle '+width);
  }
  if(width===1440||width===390)await page.screenshot({path:path.join(artifactDir,'lesson-19-'+width+'.png'),fullPage:true});


  // 26 November: derivative lesson and four mathematical laboratory modes.
  await page.goto(origin+'26.11.26.html',{waitUntil:'networkidle'});
  const lesson26=await page.evaluate(()=>({
    width:document.documentElement.scrollWidth,viewport:innerWidth,
    title:document.querySelector('h1')?.textContent.trim(),
    tasks:document.querySelectorAll('#practice > ol > li').length,
    answers:document.querySelectorAll('#practice tbody tr').length,
    math:[...document.querySelectorAll('math')].every(el=>el.namespaceURI==='http://www.w3.org/1998/Math/MathML')
  }));
  assert.ok(lesson26.width<=lesson26.viewport+2,'26 Nov lesson overflow '+width+': '+JSON.stringify(lesson26));
  assert.equal(lesson26.title,'Исследование функции с помощью производной');
  assert.equal(lesson26.tasks,10);assert.equal(lesson26.answers,10);assert.ok(lesson26.math);
  await page.locator('#quiz input[name="q0"][value="1"]').check();
  assert.match(await page.locator('#q0feedback').textContent(),/^Верно/);
  await page.locator('#quiz button[type="reset"]').click();
  assert.equal(await page.locator('#q0feedback').textContent(),'');
  await page.locator('#checklist input').first().check();
  assert.match(await page.locator('#progress').textContent(),/1 из 6/);
  await page.locator('#resetCheck').click();
  assert.match(await page.locator('#progress').textContent(),/0 из 6/);
  for(const mode of ['cubic','product','mono','trig']){
    await page.goto(origin+'26.11.26-lab.html?mode='+mode,{waitUntil:'networkidle'});
    assert.equal(await page.locator('#scenario').inputValue(),mode);
    const lab26=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));
    assert.ok(lab26.width<=lab26.viewport+2,'26 Nov lab overflow '+mode+' '+width);
    const expected={cubic:'-2 / 18',product:'0 / 16',mono:'-325 / -4',trig:'6 / 9'};
    if(mode==='cubic') assert.equal((await page.locator('#range').textContent()).replace('−','-'),expected.cubic);
    if(mode==='mono') assert.match(await page.locator('#range').textContent(),/-325 \/ -4/);
    const before=await page.locator('#range').textContent();
    await page.locator('#right').evaluate(el=>{el.value=el.min;el.dispatchEvent(new Event('input',{bubbles:true}))});
    assert.ok(await page.locator('#left').evaluate(el=>+el.value < +document.getElementById('right').value),'invalid interval');
    await page.locator('#reset').click();
    assert.equal(await page.locator('#range').textContent(),before,'reset '+mode);
    if(width===1440||width===390)await page.screenshot({path:path.join(artifactDir,'lab-26-'+mode+'-'+width+'.png'),fullPage:true});
  }
  // 29 November: native MathML, practice and all three lab scenarios.
  await page.goto(origin+'29.11.26.html',{waitUntil:'networkidle'});
  assert.equal(await page.locator('h1').textContent(),'Экстремумы функций и исследование производной');
  assert.equal(await page.locator('#practice > ol > li').count(),10);
  assert.equal(await page.locator('#practice details').count(),10);
  assert.ok(await page.locator('math').count()>30);
  assert.ok(await page.locator('math').evaluateAll(nodes=>nodes.every(n=>n.namespaceURI==='http://www.w3.org/1998/Math/MathML')));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'29 Nov lesson overflow '+width);
  await page.locator('#practice details summary').first().click();
  assert.ok(await page.locator('#practice details').first().evaluate(el=>el.open));
  const theme29=await page.locator('html').getAttribute('data-theme');
  assert.ok(['light','dark'].includes(theme29),'29 Nov initial theme');
  await page.locator('#theme').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),theme29==='dark'?'light':'dark','29 Nov theme toggle');
  await page.locator('#theme').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),theme29,'29 Nov theme restore');
  for(const mode of ['product','ends','bounds']){
    await page.goto(origin+'29.11.26-lab.html#'+mode,{waitUntil:'networkidle'});
    assert.equal(await page.locator('#scenario').inputValue(),mode);
    assert.equal(await page.locator('#graph path').count(),2);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'29 Nov lab overflow '+mode+' '+width);
    for(const value of ['0','500','1000']){
      await page.locator('#position').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},value);
      assert.ok(!/NaN|Infinity/.test(await page.locator('#yVal').textContent()));
      assert.ok(!/NaN|Infinity/.test(await page.locator('#dVal').textContent()));
    }
    if(mode==='ends'){
      await page.getByRole('button',{name:'5',exact:true}).click();
      assert.equal((await page.locator('#yVal').textContent()).replace('−','-'),'-2');
      assert.equal(await page.locator('#dVal').textContent(),'0');
    }
    if(mode==='bounds'){
      await page.getByRole('button',{name:'Правый конец',exact:true}).click();
      assert.equal((await page.locator('#yVal').textContent()).replace('−','-'),'-10');
      assert.ok((await page.locator('#trend').textContent()).includes('отрицательна'));
    }
    await page.locator('#reset').click();
    assert.equal((await page.locator('#xVal').textContent()).replace('−','-'),mode==='product'?'0':mode==='ends'?'4':'-1,5708');
    if(width===1440||width===390)await page.screenshot({path:path.join(artifactDir,'lab-29-'+mode+'-'+width+'.png'),fullPage:true});
  }
  // 3 December: lesson materials and the three source-grounded experiments.
  await page.goto(origin+'03.12.26.html',{waitUntil:'networkidle'});
  assert.equal(await page.locator('h1').textContent(),'Исследование функций и сложные тригонометрические уравнения');
  assert.equal(await page.locator('#practice .task').count(),10);
  assert.ok(await page.locator('math').count()>=40);
  assert.ok(await page.locator('math').evaluateAll(nodes=>nodes.every(n=>n.namespaceURI==='http://www.w3.org/1998/Math/MathML')));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'3 Dec lesson overflow '+width);
  await page.locator('#poster img').scrollIntoViewIfNeeded();
  await page.locator('#poster img').evaluate(image=>image.decode());
  await page.locator('.task summary').first().click();
  assert.equal(await page.locator('.task details[open]').count(),1);
  await page.locator('#clearChecks').click();
  await page.locator('[data-skill="0"]').check();
  assert.match(await page.locator('#progress').textContent(),/1 из 5/);
  if(width===1440||width===390)await page.screenshot({path:path.join(artifactDir,'lesson-03dec-'+width+'.png'),fullPage:true});
  await page.goto(origin+'03.12.26-lab.html#derivative',{waitUntil:'networkidle'});
  assert.match(await page.locator('#dout').textContent(),/Точка максимума/);
  await page.locator('#dx').focus();await page.keyboard.press('ArrowRight');
  assert.match(await page.locator('#dout').textContent(),/убывает/);
  await page.locator('#dreset').click();
  assert.match(await page.locator('#dout').textContent(),/Точка максимума/);
  await page.locator('#cmode').selectOption('log2');
  assert.match(await page.locator('#cout').textContent(),/не определено/);
  await page.locator('#cmode').selectOption('logthird');
  assert.match(await page.locator('#cout').textContent(),/Наибольшее значение −1/);
  await page.locator('#tfirst').click();
  assert.match(await page.locator('#tout').textContent(),/Уравнение выполнено/);
  await page.locator('#tsecond').click();
  assert.match(await page.locator('#tout').textContent(),/Уравнение выполнено/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'3 Dec lab overflow '+width);
  if(width===1440||width===390)await page.screenshot({path:path.join(artifactDir,'lab-03dec-'+width+'.png'),fullPage:true});
  // 6 December: source exercise parity, progress, exact roots and restriction selection.
  await page.goto(origin+'06.12.26.html',{waitUntil:'networkidle'});
  assert.equal(await page.locator('h1').textContent(),'Тригонометрические уравнения: однородные и комбинированные');
  assert.equal(await page.locator('#practice .task').count(),10);
  assert.equal(await page.locator('#practice .task details').count(),10);
  assert.ok(await page.locator('math').count()>40);
  assert.ok(await page.locator('math').evaluateAll(nodes=>nodes.every(n=>n.namespaceURI==='http://www.w3.org/1998/Math/MathML')));
  for(const mode of ['light','dark']){
    if(await page.locator('html').getAttribute('data-theme')!==mode)await page.locator('#theme').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),mode);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'6 Dec lesson overflow '+width+' '+mode);
  }
  await page.locator('#reset').click();
  await page.locator('[data-task="1"]').check();
  assert.match(await page.locator('#progress').textContent(),/1 из 10/);
  await page.locator('.task summary').first().click();
  assert.equal(await page.locator('.task details[open]').count(),1);
  await page.reload({waitUntil:'networkidle'});
  assert.ok(await page.locator('[data-task="1"]').isChecked(),'6 Dec progress persisted');
  await page.locator('#reset').click();
  assert.match(await page.locator('#progress').textContent(),/0 из 10/);
  if(width===1440||width===390)await page.screenshot({path:path.join(artifactDir,'lesson-06dec-'+width+'.png'),fullPage:true});
  await page.goto(origin+'06.12.26-lab.html#homogeneous',{waitUntil:'networkidle'});
  assert.equal(await page.evaluate(()=>location.hash),'#homogeneous');
  await page.locator('[data-angle="90"]').click();
  assert.match(await page.locator('#division').textContent(),/Деление невозможно/);
  for(const root of ['0.5','5.5']){
    await page.locator('[data-root="'+root+'"]').click();
    assert.match(await page.locator('#match').textContent(),/^Точка удовлетворяет/);
    await page.locator('#opposite').click();
    assert.match(await page.locator('#match').textContent(),/^Точка удовлетворяет/);
  }
  await page.locator('#resetAngle').click();
  assert.match(await page.locator('#angleOut').textContent(),/^0°/);
  await page.locator('#angle').focus();await page.keyboard.press('ArrowRight');
  assert.ok(Number(await page.locator('#angle').inputValue())>0);
  await page.goto(origin+'06.12.26-lab.html#selection',{waitUntil:'networkidle'});
  assert.equal(await page.evaluate(()=>location.hash),'#selection');
  for(const [i,ok] of [[0,true],[1,true],[2,false],[3,true]]){
    await page.locator('#candidate').selectOption(String(i));
    await page.locator(ok?'#accept':'#reject').click();
    assert.match(await page.locator('#selectionFeedback').textContent(),/^Верно/);
  }
  assert.match(await page.locator('#selectionProgress').textContent(),/4 из 4/);
  await page.locator('#resetSelection').click();
  assert.match(await page.locator('#selectionProgress').textContent(),/0 из 4/);
  for(const mode of ['light','dark']){
    if(await page.locator('html').getAttribute('data-theme')!==mode)await page.locator('#theme').click();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'6 Dec lab overflow '+width+' '+mode);
  }
  if(width===1440||width===390)await page.screenshot({path:path.join(artifactDir,'lab-06dec-'+width+'.png'),fullPage:true});
  assert.deepEqual(failures,[],'Matvey browser console/network failures '+width+': '+failures.join('; '));
  console.log('PASS',width+'x'+height,JSON.stringify({map:basic.map,tiles:archive.counts,heights:archive.heights,theme:width===390?'dark':'light'}));
  completed++;await page.close();
 }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
assert.equal(completed,resolutions.length);

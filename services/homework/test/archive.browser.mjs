// Exercise the tracked archive in a local temporary file, with no network or exported logs.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {folderSnapshot} from '../dashboard.mjs';
import {readFolders} from '../folders.mjs';
const dir=mkdtempSync(join(tmpdir(),'haos-archive-'));
const file=join(dir,'archive.html');
const data=readFolders('students');
assert.ok(data.length && !data.some(w=>w.issue));
writeFileSync(file,folderSnapshot(data,'test'));
const browser=await chromium.launch({channel:'chrome'});
try{
  for(const width of [1440,1024,768,390,320]){
    const page=await browser.newPage({offline:true,viewport:{width,height:900}});
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on('pageerror',()=>errors.push(true));
    await page.goto(pathToFileURL(file).href);
    assert.equal(await page.locator('#cards article').count(),4);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width);
    assert.equal(await page.locator('#windowMode').inputValue(),'current');
    const find=page.locator('#find');
    await find.fill('zzz999');
    assert.ok(await page.isVisible('#notFound'));
    await find.fill('');
    await page.selectOption('#order','missing');
    assert.ok(await page.isVisible('#compare'));
    await page.selectOption('#order','date');
    if(await page.isVisible('#queueMore')){
      assert.equal(await page.locator('#queue button').count(),3);
      await page.click('#queueMore');
      assert.ok(await page.locator('#queue button').count()>3);
      await page.click('#queueMore');
    }
    await page.locator('#roster button').first().click();
    assert.ok(await page.locator('#person').inputValue());
    assert.ok(await page.isVisible('#profile'));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'profile '+width);
    await page.locator('#days button').first().click();
    assert.ok(await page.isVisible('#journal'));
    await page.click('#return');
    assert.ok(await page.isVisible('#profile'));
    const origin=await page.inputValue('#person');
    await page.click('#everyone');
    assert.equal(await page.locator('#roster button:focus').getAttribute('data-group'),origin);
    assert.ok(await page.isHidden('#profile'));
    assert.equal(await page.locator('#person').inputValue(),'');
    await page.locator('#windowMode').selectOption('all');
    await page.locator('#queue button').first().click();
    assert.equal(await page.locator('#list details[open]').count(),1);
    await page.click('#return');
    assert.ok(await page.isVisible('#home'));
    await page.click('[data-page=journal]');
    await page.locator('#clear').click();
    await page.click('[data-page=analysis]');
    await page.locator('#reviewAudit button').nth(1).click();
    assert.equal(await page.locator('#status').inputValue(),'partialReview');
    assert.ok(await page.locator('#list li').count());
    assert.ok(await page.locator('#list em').evaluateAll(nodes=>nodes.every(n=>n.textContent==='Нет сведений')));
    await page.click('[data-page=analysis]');
    await page.locator('#reviewAudit button').first().click();
    assert.equal(await page.locator('#status').inputValue(),'noReview');
    await page.locator('#clear').click();
    await page.click('[data-page=analysis]');
    await page.locator('#planKind').selectOption('repeat');
    await page.locator('#suggestions button').first().click();
    assert.ok(await page.locator('summary').count()>=2);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'plan overflow '+width);
    await page.locator('#clear').click();
    await page.click('[data-page=analysis]');
    await page.locator('#planKind').selectOption('fixed');
    await page.locator('#reset').click();
    assert.equal(await page.locator('#planKind').inputValue(),'');
    await page.locator('#windowMode').selectOption('all');
    await page.locator('#topic').selectOption({index:1});
    await page.locator('#skills button').first().click();
    assert.ok(await page.locator('summary').count());
    assert.ok((await page.locator('#scope').textContent()).includes(' · Работ'));
    await page.locator('#clear').click();
    assert.ok(!(await page.locator('#scope').textContent()).includes(' · Работ'));
    await page.locator('#reset').click();
    await page.click('[data-page=analysis]');
    await page.locator('#windowMode').selectOption('all');
    await page.locator('#patterns button').first().click();
    assert.ok(await page.locator('#person').inputValue());
    await page.locator('summary').first().click();
    assert.ok(await page.locator('details[open] li').count());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'profile overflow '+width);
    await page.locator('#reset').click();
    await page.click('[data-page=analysis]');
    await page.locator('#windowMode').selectOption('all');
    await page.locator('#chart button').last().click();
    assert.ok(await page.locator('#period').inputValue());
    await page.locator('#metric').selectOption('quality');
    await page.locator('#chart button').first().click();
    assert.equal(await page.locator('#status').inputValue(),'assessed');
    assert.equal(errors.length,0);
    await page.close();
    console.log('Archive passed at width '+width);
  }
  // The operator sees file problems separately from missing review evidence.
  const day='2026-12-13';
  const works=[{student:'demo',display:'Демо',subject:'math',name:day,
    items:[{statement:'2+3',stream:'exercise',number:1,part:0,status:'UNKNOWN'}]}];
  const materials=[{student:'demo',date:day,path:'demo/review_docs/13.12.26.tex',kind:'review',state:'unbound'}];
  writeFileSync(file,folderSnapshot({works,materials},'test'));
  const page=await browser.newPage({offline:true,viewport:{width:320,height:900}});
  page.setDefaultTimeout(5000);
  await page.goto(pathToFileURL(file).href);
  assert.equal(await page.locator('#sourceProblems a').count(),1);
  assert.match(await page.locator('#sourceProblems a').getAttribute('href'),/students\/demo\/review_docs\/13.12.26.tex$/);
  assert.equal(await page.locator('#queueSize').innerText(),'1');
  await page.click('[data-page=files]');
  assert.equal(await page.innerText('#issues'),'1');
  await page.click('[data-page=journal]');
  await page.locator('#list summary').click();
  await page.selectOption('.observation select','received');
  await page.click('[data-page=home]');
  assert.match(await page.locator('#queue').innerText(),/ожидает проверки/);
  assert.equal(await page.locator('#list em').innerText(),'Нет сведений');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.selectOption('#windowMode','archive');
  assert.ok(await page.locator('#control').isHidden());
  await page.close();
  // The calendar is independent of the global period and groups subjects by day.
  const lesson=(name,subject='math')=>({...works[0],name,subject,review:true,
    items:[{...works[0].items[0],statement:'Сократите дробь 4/6',status:'INCORRECT',solution:'incorrect'}]});
  writeFileSync(file,folderSnapshot({works:[...works,lesson('2026-12-14'),lesson('2026-12-14-physics','physics'),
    lesson('2026-11-30'),{...lesson('2026-12-15'),student:'another'}],materials},'test'));
  const profile=await browser.newPage({offline:true,viewport:{width:320,height:900}});
  profile.setDefaultTimeout(5000);
  await profile.goto(pathToFileURL(file).href);
  await profile.selectOption('#windowMode','all');
  await profile.selectOption('#person','demo');
  assert.equal(await profile.locator('#days button').count(),2);
  assert.equal(await profile.locator('#days .none').count(),1);
  assert.equal(await profile.locator('#progressDays button').count(),2);
  assert.match(await profile.innerText('#priorities'),/Повторяется/);
  await profile.click('#days .full');
  assert.equal(await profile.locator('#list summary').count(),2);
  await profile.click('#return');
  await profile.selectOption('#calMonth','2026-11');
  assert.equal(await profile.inputValue('#period'),'');
  await profile.click('#days button');
  assert.equal(await profile.locator('#list details[open]').count(),1);
  await profile.click('#return');
  assert.equal(await profile.inputValue('#calMonth'),'2026-11');
  await profile.locator('#priorities button').first().click();
  assert.equal(await profile.locator('#list li').count(),2);
  await profile.click('#return');
  await profile.selectOption('#period','2026-12');
  assert.equal(await profile.inputValue('#calMonth'),'2026-12');
  assert.equal(await profile.locator('#progressDays button').count(),1);
  await profile.close();
  // Journal filters are item-based. Revealing context must not alter results.
  const journal=await browser.newPage({offline:true,viewport:{width:320,height:900}});
  journal.setDefaultTimeout(5000);
  const batch=Array.from({length:22},(_,index)=>({
    ...lesson('2026-12-14'),student:'p'+index,display:'Демо '+index,
    items:[lesson(day).items[0],{...works[0].items[0],number:2},
      {...works[0].items[0],number:3,status:'INCOMPLETE',solution:'partial'}]
  }));
  writeFileSync(file,folderSnapshot({works:batch,materials:[]},'test'));
  await journal.goto(pathToFileURL(file).href);
  await journal.click('[data-page=journal]');
  await journal.fill('#query','Демо');
  await journal.click('[data-key=wrongSolution]');
  assert.equal(await journal.innerText('[data-key=partialSolution] b'),'22');
  assert.equal(await journal.locator('#list li').count(),20);
  await journal.locator('#list summary').first().click();
  await journal.click('details[open] .expandWork');
  assert.equal(await journal.locator('details[open] li').count(),3);
  assert.equal(await journal.locator('li.match').count(),1);
  await journal.click('[data-page=analysis]');
  await journal.click('[data-page=journal]');
  assert.equal(await journal.inputValue('#query'),'Демо');
  assert.equal(await journal.inputValue('#status'),'wrongSolution');
  assert.ok(await journal.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await journal.click('#more');
  assert.equal(await journal.locator('#list summary').count(),22);
  assert.equal(await journal.locator('details[open] li').count(),3);
  await journal.click('details[open] .expandWork');
  assert.equal(await journal.locator('details[open] li').count(),1);
  await journal.click('[data-key=UNKNOWN]');
  assert.equal(await journal.locator('#list em').first().textContent(),'Нет сведений');
  await journal.close();
  const desk=await browser.newPage({offline:true,viewport:{width:390,height:900}});
  desk.setDefaultTimeout(5000);
  const good={...lesson('2026-12-15'),items:[{...works[0].items[0],status:'CORRECT',solution:'correct'}]};
  writeFileSync(file,folderSnapshot({works:[lesson('2026-12-14'),good,
    {...works[0],student:'pending',display:'Другая работа'},
    {...lesson('2026-12-15'),student:'photo',items:[{...works[0].items[0],status:'UNREADABLE'}]}],materials:[]},'test'));
  await desk.goto(pathToFileURL(file).href);
  assert.match(await desk.innerText('#roster .rise'),/↑ 100/);
  await desk.selectOption('#order','missing');
  assert.equal(await desk.locator('#roster button').first().getAttribute('data-group'),'pending');
  await desk.selectOption('#actionKind','photo');
  assert.equal(await desk.locator('#queue button').count(),1);
  await desk.click('#queue button');
  assert.equal(await desk.inputValue('#status'),'UNREADABLE');
  assert.ok(await desk.isVisible('#list details[open]'));
  await desk.close();
  // Combine quality by assessed item count, leaving assignments unchanged.
  const ext={student:'demo',display:'Демо',subject:'math',name:'2026-12-14-external-math-exam-29',
    external:true,source:'exam',ref:'29',review:true,
    items:[{statement:'№ 7',number:7,part:0,status:'INCORRECT',answer:'incorrect',solution:'incorrect'}],
    history:[[{status:'CORRECT',answer:'correct',solution:'correct'}]]};
  writeFileSync(file,folderSnapshot({works:[...works,ext],materials},'test'));
  const mixed=await browser.newPage({offline:true,viewport:{width:390,height:900}});
  await mixed.goto(pathToFileURL(file).href);
  assert.equal(await mixed.locator('#externalStats b').first().innerText(),'0%');
  assert.equal(await mixed.locator('#cards article b').first().innerText(),'1');
  await mixed.selectOption('#attempt','last');
  assert.equal(await mixed.locator('#externalStats b').last().innerText(),'100%');
  assert.equal(await mixed.locator('#queueSize').innerText(),'1');
  await mixed.click('[data-page=outside]');
  await mixed.locator('#externalList summary').click();
  assert.match(await mixed.locator('#externalList').innerText(),/№ 7/);
  assert.ok(await mixed.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await mixed.close();
}finally{await browser.close();rmSync(dir,{recursive:true,force:true});}

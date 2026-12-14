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
    await page.locator('#windowMode').selectOption('all');
    await page.locator('#queue button').first().click();
    assert.equal(await page.locator('summary').count(),1);
    await page.locator('#clear').click();
    await page.locator('#reviewAudit button').nth(1).click();
    assert.equal(await page.locator('#status').inputValue(),'partialReview');
    assert.ok(await page.locator('#list li').count());
    assert.ok(await page.locator('#list em').evaluateAll(nodes=>nodes.every(n=>n.textContent==='Нет сведений')));
    await page.locator('#reviewAudit button').first().click();
    assert.equal(await page.locator('#status').inputValue(),'noReview');
    await page.locator('#clear').click();
    await page.locator('#planKind').selectOption('repeat');
    await page.locator('#suggestions button').first().click();
    assert.ok(await page.locator('summary').count()>=2);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'plan overflow '+width);
    await page.locator('#clear').click();
    await page.locator('#planKind').selectOption('fixed');
    await page.locator('#reset').click();
    assert.equal(await page.locator('#planKind').inputValue(),'');
    await page.locator('#topic').selectOption({index:1});
    await page.locator('#skills button').first().click();
    assert.ok(await page.locator('summary').count());
    assert.ok((await page.locator('#scope').textContent()).includes(' · Работ'));
    await page.locator('#clear').click();
    assert.ok(!(await page.locator('#scope').textContent()).includes(' · Работ'));
    await page.locator('#reset').click();
    await page.locator('#patterns button').first().click();
    assert.ok(await page.locator('#person').inputValue());
    await page.locator('summary').first().click();
    assert.ok(await page.locator('details[open] li').count());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'profile overflow '+width);
    await page.locator('#reset').click();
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
  await page.locator('#list summary').click();
  await page.selectOption('.observation select','received');
  assert.match(await page.locator('#queue').innerText(),/ожидает проверки/);
  assert.equal(await page.locator('#list em').innerText(),'Нет сведений');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.selectOption('#windowMode','archive');
  assert.ok(await page.locator('#control').isHidden());
  await page.close();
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
  await mixed.locator('#externalList summary').click();
  assert.match(await mixed.locator('#externalList').innerText(),/№ 7/);
  assert.ok(await mixed.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await mixed.close();
}finally{await browser.close();rmSync(dir,{recursive:true,force:true});}

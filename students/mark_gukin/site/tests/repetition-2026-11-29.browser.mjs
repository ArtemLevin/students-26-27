import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const browser=await chromium.launch({headless:true});
const base=pathToFileURL(path.resolve('students/mark_gukin/site')+'/').href;
try{
 for(const [width,height] of [[375,812],[390,844],[768,1024],[1024,768],[1366,768],[1440,900],[1920,1080]]){
  const page=await browser.newPage({viewport:{width,height}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const name of ['29.11.26.html','29.11.26-lab.html','29.11.26-repetition.html']){
   await page.goto(base+name);await page.locator('h1').waitFor();
   assert.equal(await page.locator('h1').count(),1,name);
   assert.ok(await page.locator('math').count()>0,name+' MathML');
   for(const theme of ['light','dark']){
    if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#theme').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow '+width+' '+theme);
   }
   if(name.endsWith('-lab.html')){
    const before=await page.locator('#treeout').innerText();
    await page.locator('#pd').fill('0.2');
    assert.notEqual(await page.locator('#treeout').innerText(),before);
    await page.locator('[data-reset=tree]').click();
    assert.equal(await page.locator('#pd').inputValue(),'0.03');
    const slope=await page.locator('#linearout').innerText();
    await page.locator('#k').fill('-1');
    assert.notEqual(await page.locator('#linearout').innerText(),slope);
    await page.locator('[data-reset=linear]').click();
    assert.equal(await page.locator('#k').inputValue(),'1.75');
    const height=await page.locator('#heightout').innerText();
    await page.locator('#h').fill('8.1');
    assert.notEqual(await page.locator('#heightout').innerText(),height);
    const log=await page.locator('#logout').innerText();
    await page.locator('#y').fill('3');
    assert.notEqual(await page.locator('#logout').innerText(),log);
   }else if(name.endsWith('-repetition.html')){
    assert.equal(await page.locator('.task').count(),21);
    assert.equal(await page.locator('figure svg').count(),3);
    await page.locator('[data-num="1"]').check();assert.match(await page.locator('#count').innerText(),/1 из 21/);
    await page.reload();assert.equal(await page.locator('[data-num="1"]').isChecked(),true);
   }else{
    assert.equal(await page.locator('.task').count(),10);
    await page.locator('.task details summary').first().click();assert.equal(await page.locator('.task details').first().getAttribute('open'),'');
   }
  }
  assert.deepEqual(errors,[]);await page.close();console.log('PASS '+width+'x'+height);
 }
}finally{await browser.close()}

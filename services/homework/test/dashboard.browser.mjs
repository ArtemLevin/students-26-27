// Exercise the portable, synthetic HTML file. Never start or open a private database here.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {serve,offlineDemo} from '../dashboard.mjs';

const dir=mkdtempSync(join(tmpdir(),'haos-browser-'));
const file=join(dir,'demo.html');
writeFileSync(file,offlineDemo());
const browser=await chromium.launch({channel:'chrome'});
try {
  for (const width of [1440,1024,768,390,320]) {
    const page=await browser.newPage({viewport:{width,height:960},offline:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(4000);
    await page.goto(pathToFileURL(file).href);
    assert.deepEqual(errors,[]);
    const stats=page.locator('.card b');
    assert.deepEqual(await stats.allTextContents(),['83%','73%','68%','97%']);
    assert.equal(await page.locator('#body tr').count(),10);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width);
    await page.locator('.card').first().click();
    assert.ok(await page.getByRole('dialog').isVisible());
    await page.keyboard.press('Escape');
    await page.locator('#person').selectOption('1');
    assert.equal(await page.locator('#body tr').count(),1);
    await page.locator('#subject').selectOption('physics');
    assert.deepEqual(await stats.allTextContents(),['—','—','—','—']);
    await page.locator('#reset').click();
    await page.locator('#view').selectOption('last');
    assert.notEqual(await stats.nth(1).textContent(),'73%');
    await page.locator('#query').fill('полина');
    await page.locator('.name').click();
    assert.match(await page.locator('#detailTitle').textContent(),/Полина/);
    await page.locator('#close').click();
    await page.locator('#period').selectOption('custom');
    await page.locator('#start').fill('2026-12-06');
    assert.equal(await page.locator('.hit').count(),7);
    await page.locator('.hit').first().click();
    await page.keyboard.press('Escape');
    await page.locator('.check').first().click();
    assert.equal(await page.locator('#detailTitle').textContent(),'Ждут подтверждения');
    assert.deepEqual(errors,[]);
    console.log('Offline dashboard passed at width '+width);
    await page.close();
  }
  // The folder view uses the authenticated loopback server and synthetic records only.
  const source=[{student:'sample',name:'2026-01-01',subject:'math',items:[
    {stream:'exercise',number:1,part:0,status:'UNKNOWN',statement:'<img src=x>'}
  ]}];
  const {server,url}=await serve(()=>source,true);
  try {
    const page=await browser.newPage({viewport:{width:320,height:800}});
    page.setDefaultTimeout(5000);
    await page.goto(url);
    await page.locator('#openArchive').click();
    assert.equal(await page.locator('#windowMode').inputValue(),'archive');
    await page.click('[data-page=journal]');
    await page.locator('summary').click();
    assert.equal(await page.locator('li p').textContent(),'<img src=x>');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    source[0].items[0].competency={id:'a1',title:'Проверка карты'};
    source[0].items[0].status='UNREADABLE';
    await page.locator('#refresh').click();
    await page.locator('#list em').getByText('Неразборчиво',{exact:true}).waitFor({state:'attached'});
    await page.click('[data-page=analysis]');
    await page.locator('#links button').click();
    assert.match(await page.locator('#scope').textContent(),/Проверка карты/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('#clear').click();
    assert.doesNotMatch(await page.locator('#scope').textContent(),/Проверка карты/);
    await page.close();
  } finally {server.close();}
} finally {
  await browser.close();
  rmSync(dir,{recursive:true,force:true});
}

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
}finally{await browser.close();rmSync(dir,{recursive:true,force:true});}

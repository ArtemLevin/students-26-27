// Run against the complete offline build. Keep pupils and statements out of logs.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
const file='homework.html';
const payload=readFileSync(file,'utf8').match(/atob\("(H4sI[A-Za-z0-9+/=]+)"\)/)[1];
const {works}=JSON.parse(gunzipSync(Buffer.from(payload,'base64')));
const browser=await chromium.launch({channel:'chrome'});
try{
  const page=await browser.newPage({offline:true,viewport:{width:390,height:900}});
  const errors=[];
  page.on('pageerror',()=>errors.push(true));
  await page.goto(pathToFileURL(file).href);
  await page.waitForSelector('#roster button');
  await page.selectOption('#windowMode','all');
  await page.click('[data-page=journal]');
  const counts=await page.evaluate(limit=>{
    const more=document.getElementById('more');
    for(let i=0;i<limit&&!more.hidden;i++)more.click();
    const count=s=>document.querySelectorAll('#list details '+s).length;
    return {items:count('.statement'),math:count('.statement math'),
      fallback:count('[title="Исходная запись формулы"]')};
  },works.length);
  console.log(counts);
  assert.equal(errors.length,0);
  assert.equal(counts.items,works.reduce((sum,w)=>sum+w.items.length,0));
  assert.ok(counts.math>0);
  assert.equal(counts.fallback,0);
}finally{await browser.close();}

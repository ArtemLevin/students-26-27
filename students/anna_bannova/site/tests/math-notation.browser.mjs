import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const playwright=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const site=path.resolve('students/anna_bannova/site');
const pages=fs.readdirSync(site).filter(f=>/^\d\d\.\d\d\.\d\d(?:-lab)?\.html$/.test(f)).sort();
assert.ok(pages.length>=25);
const artifact=path.resolve('anna-math-browser');fs.mkdirSync(artifact,{recursive:true});
const findings=[];
for(const name of ['chromium','firefox','webkit']){
 const browser=await playwright[name].launch({headless:true});
 try {
  const page=await browser.newPage();
  let errors=[];page.on('pageerror',e=>errors.push(String(e)));
  for(const file of pages){
   for(const width of [390,1440]){
    errors=[];await page.setViewportSize({width,height:900});
    await page.goto(pathToFileURL(path.join(site,file)).href);
    for(const theme of ['light','dark']){
     await page.evaluate(t=>{document.documentElement.dataset.theme=t},theme);
     const result=await page.evaluate(()=>{
      const all=[...document.querySelectorAll('math')],bad=[];
      for(const root of all){
       if(root.namespaceURI!=='http://www.w3.org/1998/Math/MathML')bad.push('namespace');
       for(const el of root.querySelectorAll('mfrac,msup,msub,mroot,mover,munder,msubsup')){
        const arity=el.localName==='msubsup'?3:2;
        if(el.children.length!==arity)bad.push(el.localName+':'+el.children.length);
       }
       if(root.getClientRects().length&&root.getBoundingClientRect().height===0)bad.push('zero height');
      }
      const viewport=document.documentElement.clientWidth,overflow=document.documentElement.scrollWidth-viewport;
      const offenders=overflow>2?[...document.querySelectorAll('body *')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.right>viewport+2&&!el.closest('math')}).sort((a,b)=>b.getBoundingClientRect().right-a.getBoundingClientRect().right).slice(0,12).map(el=>({tag:el.tagName,id:el.id,cls:typeof el.className==='string'?el.className:'',right:Math.round(el.getBoundingClientRect().right),width:Math.round(el.getBoundingClientRect().width)})):[];
      return {math:all.length,bad,overflow,offenders};
     });
     findings.push({name,file,width,theme,...result,errors:[...errors]});
     if(name==='chromium'&&['04.10.26.html','22.11.26.html','22.11.26-lab.html'].includes(file))await page.screenshot({path:path.join(artifact,file+'-'+width+'-'+theme+'.png'),fullPage:true});
    }
   }
  }
  errors=[];await page.goto(pathToFileURL(path.join(site,'04.10.26.html')).href);
  for(const button of await page.locator('.rule-tabs button').all()){await button.click();assert.equal(await page.locator('#ruleMath math').count(),1);}
  for(const button of await page.locator('.step-buttons button').all()){await button.click();assert.equal(await page.locator('#workEquation math').count(),1);}
  assert.deepEqual(errors,[],name+' workbench errors');
  errors=[];await page.goto(pathToFileURL(path.join(site,'22.11.26-lab.html')).href);
  for(const button of await page.locator('[data-angle]').all()){await button.click();assert.equal(await page.locator('#radval math').count(),1);}
  await page.locator('#inverse').click();assert.equal(await page.locator('#inverseVal math').count(),1);
  assert.deepEqual(errors,[],name+' trigonometry errors');
 } finally {await browser.close();fs.writeFileSync(path.join(artifact,'report.json'),JSON.stringify(findings,null,2));}
}
const failures=findings.filter(x=>x.bad.length||x.errors.length||x.overflow>2);
console.log(JSON.stringify({checks:findings.length,failures},null,2));
assert.equal(failures.length,0,'Browser errors, invalid MathML or document overflow; inspect report.json');

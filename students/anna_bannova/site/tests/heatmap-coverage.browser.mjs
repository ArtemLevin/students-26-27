import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import vm from 'node:vm';
import {LESSONS} from '../lesson-registry.js';
import {cumulativeCoverage,normalizeCoverageCatalog} from '../../../../shared/student-dashboard/learning-coverage.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=process.cwd(),student='students/anna_bannova/site/';
const sandbox={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,student,'competency-map-data.js'),'utf8'),sandbox);
const catalog=normalizeCoverageCatalog(sandbox.window.COMPETENCY_MAP_DATA);
const model=cumulativeCoverage(LESSONS,{knownIds:catalog.ids});
const mastery=JSON.parse(fs.readFileSync(path.join(root,student,'data/mastery-state.json'),'utf8'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{try{const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res)}catch{res.writeHead(500);res.end()}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+'/'+student+'index.html';
let browser;
try{
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.route('https://**',r=>r.abort());
 for(const width of [390,1440]){
  await page.setViewportSize({width,height:900});
  await page.goto(url);
  if(await page.locator('script[data-heatmap-version="2"]').count()){
    await page.waitForFunction(()=>document.querySelector('atlas-learning-coverage')?.dataset.status==='ready');
    await page.locator('[data-heatmap-legacy-toggle]').click();
  }
  await page.locator('#radialMap .cell').first().waitFor();
  await page.waitForFunction(href=>document.querySelector('#latestLink')?.getAttribute('href')===href,LESSONS[0].href);
  assert.equal(await page.locator('#latestLink').getAttribute('href'),LESSONS[0].href);
  assert.equal(await page.locator('#radialMap .cell').count(),catalog.ids.size);
  assert.equal(await page.locator('#centerAssessed').textContent(),model.byId.size+' / '+catalog.ids.size);
  for(const [id,e] of model.byId){const cell=page.locator('#radialMap [data-id="'+id+'"]');assert.match(await cell.getAttribute('class'),new RegExp('coverage-'+e.relation));}
  assert.equal(await page.locator('#radialMap .is-fresh').count(),model.newIds.size);
  await page.locator('#levelFilters [data-filter="new"]').click();
  assert.equal(await page.locator('#radialMap .cell:not(.is-dim)').count(),model.newIds.size);
  await page.locator('#levelFilters [data-filter="all"]').click();
  const id='text_17';await page.locator('#radialMap [data-id="'+id+'"]').dispatchEvent('click');
  const links=await page.locator('#detailProof a').evaluateAll(nodes=>nodes.map(a=>a.href));
  assert.deepEqual(links,model.byId.get(id).entries.map(e=>new URL(e.href+'#'+encodeURIComponent(e.anchor),url).href));
  await page.locator('[data-map-mode="confirmed"]').click();
  assert.equal(await page.locator('#radialMap .cell.level-0').count(),catalog.ids.size-Object.keys(mastery.levels).length);
  for(const [key,value] of Object.entries(mastery.levels))assert.match(await page.locator('#radialMap [data-id="'+key+'"]').getAttribute('class'),new RegExp('level-'+value.level));
  await page.locator('[data-map-mode="coverage"]').click();
  assert.equal(await page.locator('#radialMap .is-fresh').count(),model.newIds.size);
  for(const theme of ['light','dark']){
   await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
   const report=await page.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth}));
   assert.ok(report.s<=report.w+2,JSON.stringify({width,theme,report}));
   fs.mkdirSync('anna-math-browser',{recursive:true});await page.screenshot({path:'anna-math-browser/heatmap-'+width+'-'+theme+'.png',fullPage:true});
  }
 }
 // Verify the real historical lesson navigation from the current cabinet, not an outdated latest date.
 await page.goto(url);
 await page.locator('a[href="lessons.html"]').first().click();
 await page.locator('a[href="23.10.26.html"]').first().waitFor();
 await page.locator('a[href="23.10.26.html"]').first().click();
 assert.ok(page.url().endsWith('/23.10.26.html'));
 assert.equal(await page.locator('#steps li:not([hidden])').count(),1);
 assert.deepEqual(errors,[]);
 console.log('Anna radial heatmap: all coverage cells, new filter, historical links, mastery switch and responsive widths passed');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}

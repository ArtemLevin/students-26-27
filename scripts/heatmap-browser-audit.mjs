import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {chromium} from 'playwright';
const ids=['anna_bannova','anna_trapeznikova','daniil_khriastov','denis_ermolaev','ekaterina','ekaterina_gnedkova','filipp_luzianin','jaroslav_gavrilov','jaroslav_vereschagin','kirill_zinoviev','mark_gukin','matvey_gorbachev','nadya_klimenko','nastya_pavlova','nikol_sarkisyants','sofya_kalney','sofya_khomenko','sofya_luzianina','timofey','volodia_khachaturian','volodia_khachaturian_math','xenia_klykova','xenia_vasilchenko'];
const rank={historical:1,touched:2,practiced:3,assessed:4};
const valid=o=>o&&typeof o.competencyId==='string'&&['touched','practiced','assessed'].includes(o.relation)&&typeof o.evidenceAnchor==='string'&&/^[A-Za-z][A-Za-z0-9_-]*$/.test(o.evidenceAnchor);
const canonical=lessons=>[...new Set(lessons.flatMap(l=>(l.outcomes||[]).filter(valid).map(o=>JSON.stringify([l.date,o.competencyId,o.relation,o.evidenceAnchor]))))].sort();
const root=process.cwd();
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{try{
 const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
 if(!file.startsWith(root+path.sep))throw Error('outside root');
 const data=await fs.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);
}catch{res.writeHead(404);res.end('Not found')}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const shard=Number(process.env.HEATMAP_SHARD||0),shards=Number(process.env.HEATMAP_SHARDS||1);
const reports=[];const out='heatmap-browser-report';await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 for(const student of ids.filter((_,i)=>i%shards===shard)){
  const report={student,status:'failed',errors:[],pageErrors:[]};reports.push(report);
  const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  const page=await context.newPage();page.on('pageerror',e=>report.pageErrors.push(String(e)));
  try{
   const base='students/'+student+'/';
   const contract=JSON.parse(await fs.readFile(base+'student-contract.json','utf8'));
   const dir=base+contract.lessons.metadataDir;
   const metadata=await Promise.all((await fs.readdir(dir)).filter(n=>n.endsWith('.lesson.json')).map(async n=>JSON.parse(await fs.readFile(dir+'/'+n,'utf8'))));
   await page.route('**/*',r=>r.request().url().startsWith(origin+'/')||r.request().url().startsWith('data:')?r.continue():r.abort());
   const url=origin+'/'+base+'site/index.html';
   await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
   const expectedInput=await page.evaluate(async({base,origin,contract})=>{
    const url=origin+'/'+base+contract.competencies.catalog;
    const cat=url.endsWith('.json')?await fetch(url).then(r=>{if(!r.ok)throw Error('Catalog HTTP '+r.status);return r.json()}):await import(url).then(()=>window.COMPETENCY_MAP_DATA);
    const registry=await import(origin+'/'+base+contract.lessons.registry);
    return {catalog:cat.groups.flatMap(g=>g.items.map(i=>i.id)),lessons:registry.LESSONS};
   },{base,origin,contract});
   const known=new Set(expectedInput.catalog);
   assert.equal(known.size,expectedInput.catalog.length,'duplicate catalog IDs');
   assert.deepEqual(canonical(expectedInput.lessons),canonical(metadata),'canonical metadata/registry mismatch');
   const expected=new Map();
   const note=(id,relation)=>{if(known.has(id)&&(!expected.has(id)||rank[relation]>rank[expected.get(id)]))expected.set(id,relation)};
   for(const l of metadata)for(const o of l.outcomes||[])if(valid(o)){assert.ok(known.has(o.competencyId),'unknown canonical skill '+o.competencyId);note(o.competencyId,o.relation)}
   const canonicalExpected=new Map(expected);
   for(const l of expectedInput.lessons)for(const o of l.outcomes||[])if(!valid(o)&&typeof o.label==='string'&&o.label.trim()&&Number.isInteger(o.level)&&o.level>0&&o.level<=4)note(o.competencyId,'historical');
   const verify=(actual,wanted,view)=>{
    assert.equal(actual.length,known.size,view+' number of cells');
    assert.equal(new Set(actual.map(x=>x[0])).size,known.size,view+' duplicate cells');
    const actualMap=new Map(actual);
    for(const id of known)assert.equal(actualMap.get(id),wanted.get(id)||'none',view+' '+id);
   };
   const host=page.locator('atlas-learning-coverage');
   const native=student==='sofya_luzianina'||await page.locator('[data-map-mode="coverage"]').count()>0&&await page.locator('#radialMap').count()>0;
   report.lessons=metadata.length;report.catalog=known.size;report.canonicalCovered=canonicalExpected.size;report.coveredIncludingLegacy=expected.size;report.native=native;
   if(await page.locator('script[data-atlas-learning-coverage]').count()){
    await page.waitForFunction(()=>['ready','error'].includes(document.querySelector('atlas-learning-coverage')?.dataset.status),{},{timeout:30000});
    assert.equal(await host.getAttribute('data-status'),'ready','shared coverage did not load');
    const matrix=await host.locator('button[data-skill]').evaluateAll(nodes=>nodes.map(n=>[n.dataset.skill,['historical','touched','practiced','assessed'].find(r=>n.classList.contains(r))||'none']));
    verify(matrix,expected,'matrix');
    assert.equal(Number(await host.getAttribute('data-covered')),expected.size,'summary');
    report.matrix='pass';
    if(!native){
      const radial=host.locator('svg[data-coverage-radial] path[data-radial-skill]');
      const actual=await radial.evaluateAll(nodes=>nodes.map(n=>[n.dataset.radialSkill,n.dataset.relation]));
      verify(actual,expected,'shared radial');
      const colors=await radial.evaluateAll(nodes=>nodes.map(n=>[n.dataset.relation,getComputedStyle(n).fill,n.getBoundingClientRect().width]));
      assert.ok(colors.every(([,fill,w])=>fill!=='none'&&w>0),'radial path invisible');
      if(expected.size){const id=expected.keys().next().value;await host.locator('[data-radial-skill="'+id+'"]').dispatchEvent('click');await host.locator('[data-coverage-detail]').waitFor();assert.ok(await host.locator('[data-coverage-detail] li').count()>0,'radial evidence detail missing')}
      report.radial='shared-pass';
    }
   }
   if(native){
    const nativeCells=page.locator('#radialMap path[data-id]');
    await nativeCells.first().waitFor({timeout:30000});
    const mode=page.locator('[data-map-mode="coverage"]');assert.equal(await mode.getAttribute('aria-pressed'),'true','coverage is not default');
    const cells=await nativeCells.evaluateAll(nodes=>nodes.map(n=>[n.dataset.id,n.dataset.coverage||['historical','touched','practiced','assessed'].find(r=>n.classList.contains('coverage-'+r))||'none']));
    verify(cells,student==='denis_ermolaev'?expected:canonicalExpected,'native radial');
    report.radial='native-pass';
   }
   assert.ok(report.radial,'no canonical radial map detected');
   await page.setViewportSize({width:390,height:844});
   const overflow=await page.evaluate(()=>({document:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth}));
   report.mobileOverflow=overflow.document-overflow.viewport;
   if(!native){
    const comparison=await host.evaluate(h=>{
      const radial=h.shadowRoot.querySelector('.radial-coverage');
      const width=document.documentElement.clientWidth;
      const before=document.documentElement.scrollWidth;
      const bounds=radial.getBoundingClientRect();
      radial.style.display='none';
      const without=document.documentElement.scrollWidth;
      radial.style.removeProperty('display');
      return {before,without,width,radialWidth:bounds.width,radialRight:bounds.right};
    });
    report.mobileBaselineOverflow=Math.max(0,comparison.without-comparison.width);
    report.mobileRadialDelta=Math.max(0,comparison.before-comparison.without);
    assert.ok(report.mobileRadialDelta<=2,'new radial introduced horizontal overflow '+JSON.stringify(comparison));
   }
   report.status='passed';
   console.log('PASS '+JSON.stringify(report));
   if(process.env.HEATMAP_SCREENSHOTS==='1')await page.screenshot({path:out+'/'+student+'.png',fullPage:true,timeout:30000});
  }catch(e){report.errors.push(String(e));console.error('FAIL '+student+' '+String(e));}
  finally{await context.close();await fs.writeFile(out+'/shard-'+shard+'.json',JSON.stringify(reports,null,2));}
 }
}finally{await browser.close();await new Promise(r=>server.close(r))}
assert.ok(reports.every(r=>r.status==='passed'),JSON.stringify(reports.filter(r=>r.status!=='passed')));

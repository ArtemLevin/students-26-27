import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const ids=['anna_bannova','anna_trapeznikova','daniil_khriastov','denis_ermolaev','ekaterina','ekaterina_gnedkova','filipp_luzianin','jaroslav_gavrilov','jaroslav_vereschagin','kirill_zinoviev','mark_gukin','matvey_gorbachev','nadya_klimenko','nastya_pavlova','nikol_sarkisyants','sofya_kalney','sofya_khomenko','sofya_luzianina','timofey','volodia_khachaturian','volodia_khachaturian_math','xenia_klykova','xenia_vasilchenko'];
const rank={historical:1,touched:2,practiced:3,assessed:4};
const valid=o=>o&&typeof o.competencyId==='string'&&['touched','practiced','assessed'].includes(o.relation)&&typeof o.evidenceAnchor==='string'&&/^[A-Za-z][A-Za-z0-9_-]*$/.test(o.evidenceAnchor);
const canonical=lessons=>[...new Set(lessons.flatMap(l=>(l.outcomes||[]).filter(valid).map(o=>JSON.stringify([l.date,o.competencyId,o.relation,o.evidenceAnchor]))))].sort();
const root=process.cwd();
const studentFilter=process.env.HEATMAP_STUDENT||'';
if(studentFilter)assert.match(studentFilter,/^[a-z0-9]+(?:_[a-z0-9]+)*$/,'Expected a cabinet ID');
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
 const selected=studentFilter?[studentFilter]:ids.filter((_,i)=>i%shards===shard);
 assert.ok(selected.length,'Expected at least one heatmap cabinet');
 for(const student of selected){
  const report={student,status:'failed',errors:[],pageErrors:[]};reports.push(report);
  const context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  const page=await context.newPage();page.on('pageerror',e=>report.pageErrors.push(String(e)));page.on('console',m=>{if(m.type()==='error'&&m.text().includes('Atlas learning coverage:'))report.errors.push(m.text());});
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
   const unified=await page.locator('script[data-heatmap-version="2"]').count()>0;
   assert.ok(unified,'cabinet missing explicit Heatmap 2.0 adapter');
   if(unified){
    await page.waitForFunction(()=>['ready','error'].includes(document.querySelector('atlas-learning-coverage')?.dataset.status),{},{timeout:30000});
    assert.equal(await host.getAttribute('data-status'),'ready','unified component did not load');
    assert.equal(await host.getAttribute('data-heatmap-version'),'2');
    assert.equal(await host.getAttribute('data-mode'),'coverage');
    assert.equal(await host.getAttribute('data-view'),'radial');
    assert.equal(await host.getAttribute('data-legacy-active'),'false');
    assert.equal(await page.locator('#map > atlas-learning-coverage').count(),1,'original navigation anchor lost');
    const old=page.locator('#map > [data-heatmap-legacy-hidden], #catalog > [data-heatmap-legacy-hidden]');
    const extraCatalog=await page.locator('script[data-legacy-catalog="#catalog"]').count()>0;
    if(extraCatalog){
      assert.ok(await page.locator('#catalog > [data-heatmap-legacy-hidden]').count()>0,'standalone catalog still visible');
      await page.locator('[data-heatmap-catalog-link]').click();
      assert.equal(await host.getAttribute('data-view'),'matrix','catalog navigation did not open matrix');
      await host.locator('[data-heatmap-view="radial"]').click();
    }
    assert.ok(await old.count()>0,'legacy projection not suppressed');
    assert.ok(await old.evaluateAll(nodes=>nodes.every(n=>n.hidden&&n.inert&&getComputedStyle(n).display==='none')),'duplicate legacy projection is visible');
    const masteryPath=base+contract.competencies.mastery;
    const mastery=masteryPath.endsWith('.json')?JSON.parse(await fs.readFile(masteryPath,'utf8')):{levels:(await import(pathToFileURL(path.resolve(masteryPath)).href)).mastery};
    const expectedMastery=new Map(Object.entries(mastery.levels).map(([id,e])=>[id,String(e.level)]));
    for(const mode of ['coverage','mastery']){
     await host.locator('[data-heatmap-mode="'+mode+'"]').click();
     for(const view of ['radial','matrix']){
      await host.locator('[data-heatmap-view="'+view+'"]').click();
      assert.equal(await host.locator('[data-heatmap-active-view]').count(),1,'duplicate active view');
      assert.equal(await host.locator('[data-heatmap-active-view]').getAttribute('data-heatmap-active-view'),view);
      assert.equal(await host.locator('[data-heatmap-active-view="'+(view==='radial'?'matrix':'radial')+'"]').count(),0);
      const selector=view==='radial'?'path[data-radial-skill]':'button[data-skill]';
      const cells=host.locator(selector),actual=await cells.evaluateAll(nodes=>nodes.map(n=>[n.dataset.radialSkill||n.dataset.skill,n.dataset.state]));
      verify(actual,mode==='coverage'?expected:expectedMastery,mode+' '+view);
      assert.equal(await cells.evaluateAll(nodes=>nodes.every(n=>n.getBoundingClientRect().width>0)),true,'invisible cell');
      const wanted=mode==='coverage'?expected:expectedMastery;
      await host.locator('[data-heatmap-filter]').selectOption('covered');
      const visible=await cells.evaluateAll(nodes=>nodes.filter(n=>n.dataset.filtered!=='true').length);
      assert.equal(visible,wanted.size,'filter count');
      await host.locator('[data-heatmap-filter]').selectOption('all');
     }
    }
    await host.locator('[data-heatmap-mode="coverage"]').click();
    await host.locator('[data-heatmap-view="radial"]').click();
    if(expected.size){
     const id=expected.keys().next().value;
     await host.locator('path[data-radial-skill="'+id+'"]').dispatchEvent('click');
     const detail=host.locator('[data-coverage-detail]');
     await detail.waitFor();
     assert.equal(await detail.locator('[data-detail-coverage]').count(),1);
     assert.equal(await detail.locator('[data-detail-mastery]').count(),1);
     assert.ok(await detail.locator('li').count()>0,'history absent');
     const history=await detail.locator('a').evaluateAll(nodes=>nodes.map(n=>n.href));
     await host.locator('[data-heatmap-mode="mastery"]').click();
     assert.deepEqual(await detail.locator('a').evaluateAll(nodes=>nodes.map(n=>n.href)),history,'switch lost evidence links');
     await host.locator('[data-heatmap-view="matrix"]').click();
     assert.deepEqual(await detail.locator('a').evaluateAll(nodes=>nodes.map(n=>n.href)),history,'view switch lost selection');
     await detail.getByRole('button',{name:'Закрыть сведения о компетенции'}).click();
     assert.equal(await detail.count(),0);
    }
    await page.locator('[data-heatmap-legacy-toggle]').click();
    assert.equal(await host.getAttribute('data-legacy-active'),'true');
    assert.equal(await host.isVisible(),false);
    assert.equal(await old.count(),0,'legacy fallback failed');
    await page.locator('[data-heatmap-legacy-toggle]').click();
    assert.equal(await host.isVisible(),true);
    await host.locator('[data-heatmap-mode="coverage"]').click();
    await host.locator('[data-heatmap-view="radial"]').click();
    report.radial='unified-pass';report.matrix='unified-pass';report.mastery='pass';report.unified=true;
   }else if(await page.locator('script[data-atlas-learning-coverage]').count()){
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
   if(native&&!unified){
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
   if(unified){
    await page.waitForFunction(()=>{const h=document.querySelector('atlas-learning-coverage'),f=h?.shadowRoot?.querySelector('.frame'),svg=h?.shadowRoot?.querySelector('svg');return innerWidth===390&&f?.getBoundingClientRect().width>0&&svg?.getBoundingClientRect().width>0;},{},{timeout:5000});
    const bounds=await host.evaluate(h=>{const r=h.shadowRoot.querySelector('.frame').getBoundingClientRect();const s=h.shadowRoot.querySelector('svg').getBoundingClientRect();return {width:r.width,svgWidth:s.width,scroll:h.shadowRoot.querySelector('.frame').scrollWidth}});
    assert.ok(bounds.width>0&&bounds.svgWidth>0&&bounds.svgWidth<=bounds.width+2&&bounds.scroll<=bounds.width+2,'unified component overflows '+JSON.stringify(bounds));
   }else if(!native){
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

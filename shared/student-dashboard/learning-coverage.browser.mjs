// Browser contract for every canonical coverage page. Real HTTP, one Chromium instance.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {syncCoverage} from '../../scripts/sync-learning-coverage.mjs';
import {loadCompetencyCatalog,parseLessonRegistrySource} from '../../pipeline/student/publication-contract.mjs';
import {cumulativeCoverage,normalizeCoverageCatalog} from './learning-coverage.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const report=syncCoverage({root});assert.equal(report.missing.length,0);
const chrome=['google-chrome','google-chrome-stable','chromium','chromium-browser'].map(name=>spawnSync('which',[name],{encoding:'utf8'})).find(r=>r.status===0)?.stdout.trim();
assert.ok(chrome,'Chromium is required for coverage release QA');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
let reviewFixture=null;
const server=http.createServer((req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
  if(reviewFixture&&url.pathname===reviewFixture.path){
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify(reviewFixture.data));return;
  }
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
  fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 }catch{res.writeHead(500);res.end();}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port;
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'atlas-coverage-'));
const chromeProcess=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile],{stdio:'ignore'});
const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
let socket,seq=0;const pending=new Map(),failures=[];
try{
 let port=0;
 for(let i=0;i<300;i++){
  const file=path.join(profile,'DevToolsActivePort');
  if(fs.existsSync(file)){port=Number(fs.readFileSync(file,'utf8').split('\n')[0]);break;}
  if(chromeProcess.exitCode!==null)throw Error('Chromium exited before initialization');
  await pause(100);
 }
 assert.ok(port,'No Chrome DevTools port');
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 socket=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((ok,no)=>{socket.onopen=ok;socket.onerror=no});
 socket.onmessage=event=>{const m=JSON.parse(event.data);if(m.id&&pending.has(m.id)){const f=pending.get(m.id);pending.delete(m.id);f(m);}};
 const call=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},15000);
  pending.set(id,m=>{clearTimeout(timer);m.error?reject(Error(m.error.message)):resolve(m.result);});
  socket.send(JSON.stringify({id,method,params}));
 });
 const run=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 async function until(expression){
  for(let i=0;i<200;i++){try{const value=await run(expression);if(value)return value;}catch{}await pause(75);}
  throw Error('Timed out waiting for '+expression);
 }
 await call('Runtime.enable');await call('Page.enable');await call('Network.enable');
 // The module is local; remote images/fonts/services must not delay the release gate.
 await call('Network.setBlockedURLs',{urls:['https://*']});
 for(const page of report.files){
  try{
   const studentRoot=path.join(root,page.split('/').slice(0,2).join('/'));
   const contract=JSON.parse(fs.readFileSync(path.join(studentRoot,'student-contract.json'),'utf8'));
   const catalog=normalizeCoverageCatalog(loadCompetencyCatalog(path.join(studentRoot,contract.competencies.catalog)).data);
   const lessons=parseLessonRegistrySource(fs.readFileSync(path.join(studentRoot,contract.lessons.registry),'utf8'));
   const model=cumulativeCoverage(lessons,{knownIds:catalog.ids,includeLegacy:true});
   const native=report.native.includes(page);
   const mobile=page.includes('filipp_luzianin/site/heatmap.html')||page.includes('anna_bannova/');
   await call('Emulation.setDeviceMetricsOverride',{width:mobile?390:1366,height:900,deviceScaleFactor:1,mobile});
   const url=origin+'/'+page;
   reviewFixture=null;
   if(page==='students/filipp_luzianin/site/index.html'){
     const date=[...lessons].map(l=>l.date).sort().at(-1);
     reviewFixture={path:'/students/filipp_luzianin/site/data/homework-reviews.json',
       data:{studentId:contract.studentId,version:1,reviews:[{date,attempt:1},{date,attempt:2}]}};
   }
   await call('Page.navigate',{url});
   await until('location.href==='+JSON.stringify(url)+' && document.readyState!=="loading"');
   if(native){
    await until("document.getElementById('map')?.dataset.mapView==='coverage' && document.getElementById('coverageSummary')?.textContent.includes('За весь курс:')");
    assert.equal(await run("document.querySelectorAll('#radialMap [data-coverage]').length"),model.byId.size);
    await run("document.querySelector('[data-filter=new-latest]').click()");
    assert.equal(await run("document.querySelectorAll('#radialMap [data-coverage]:not(.is-dimmed)').length"),model.newIds.size);
    await run("document.querySelector('[data-map-mode=mastery]').click()");
    assert.equal(await run("document.getElementById('map').dataset.mapView"),'mastery');
   }else{
    const status=await until("(()=>{const h=document.querySelector('atlas-learning-coverage');return h&&['ready','error'].includes(h.dataset.status)?h.dataset.status:null})()");
    assert.equal(status,'ready');
    if(page.endsWith('/site/index.html')){
      await until("!!document.body.dataset.atlasHome");
      const home=await run(`(()=>{const r=document.querySelector('atlas-student-home').shadowRoot;
        r.querySelector('.actions button').click();
        return {name:r.querySelector('.brand strong').textContent,open:r.querySelector('details').open,
          count:r.querySelectorAll('article').length,latest:r.querySelector('.latest a')?.href||null};})()`);
      const latest=[...lessons].sort((a,b)=>b.date.localeCompare(a.date))[0];
      if(reviewFixture){
        await until("document.querySelector('atlas-student-home').shadowRoot.querySelectorAll('a.review').length===4");
        const links=await run("[...document.querySelector('atlas-student-home').shadowRoot.querySelectorAll('a.review')].map(a=>a.href)");
        const base=new URL('../review_docs/'+latest.date.slice(2).split('-').reverse().join('.')+'-review',url).href;
        assert.deepEqual(links,[base+'.pdf',base+'-attempt-2.pdf',base+'.pdf',base+'-attempt-2.pdf']);
      }
      assert.deepEqual(home,{name:contract.studentName,open:true,count:lessons.length,latest:latest?new URL(latest.href,url).href:null});
    }
    const unified=await run("document.querySelector('atlas-learning-coverage').dataset.heatmapVersion==='2'");
    if(unified)await run("document.querySelector('atlas-learning-coverage').shadowRoot.querySelector('[data-heatmap-view=matrix]').click()");
    const actual=await run("(()=>{const h=document.querySelector('atlas-learning-coverage');return {total:+h.dataset.total,covered:+h.dataset.covered,fresh:+h.dataset.newCount,cells:h.shadowRoot.querySelectorAll('button[data-skill]').length}})()");
    assert.deepEqual(actual,{total:catalog.ids.size,covered:model.byId.size,fresh:model.newIds.size,cells:catalog.ids.size});
    const newCount=await run("(()=>{const r=document.querySelector('atlas-learning-coverage').shadowRoot;const s=r.querySelector('select');s.value='new';s.dispatchEvent(new Event('change'));return r.querySelectorAll('button[data-skill]').length})()");
    assert.equal(newCount,model.newIds.size);
    const coveredCount=await run("(()=>{const r=document.querySelector('atlas-learning-coverage').shadowRoot;const s=r.querySelector('select');s.value='covered';s.dispatchEvent(new Event('change'));return r.querySelectorAll('button[data-skill]').length})()");
    assert.equal(coveredCount,model.byId.size);
    if(coveredCount){
     const result=await run("(()=>{const r=document.querySelector('atlas-learning-coverage').shadowRoot;const b=r.querySelector('button[data-skill]');b.click();return {pressed:b.getAttribute('aria-pressed'),heading:r.querySelector('[data-coverage-detail] h3')?.textContent,entries:r.querySelectorAll('[data-coverage-detail] li').length}})()");
     assert.equal(result.pressed,'true');assert.ok(result.heading);assert.ok(result.entries>0);
     const opened=await run("(()=>{const r=document.querySelector('atlas-learning-coverage').shadowRoot,b=r.querySelector('button[data-skill][aria-pressed=true]'),p=r.querySelector('[data-coverage-detail]');return {id:b.dataset.skill,inline:p.parentElement===b.closest('.group')&&p===b.closest('.group').lastElementChild,expanded:b.getAttribute('aria-expanded'),controls:b.getAttribute('aria-controls'),panelId:p.id,links:[...p.querySelectorAll('a')].map(a=>a.href),count:r.querySelectorAll('[data-coverage-detail]').length}})()");
     assert.equal(opened.inline,true);assert.equal(opened.expanded,'true');assert.equal(opened.controls,opened.panelId);assert.equal(opened.count,1);
     const expectedLinks=model.byId.get(opened.id).entries.flatMap(entry=>{
       if(typeof entry.href!=='string'||!entry.href||entry.href.startsWith('/')||entry.href.split('/').includes('..'))return [];
       const site=new URL('students/'+page.split('/')[1]+'/site/',origin+'/'),url=new URL(entry.href,site);
       if(url.origin!==site.origin||!url.pathname.startsWith(site.pathname)||!url.pathname.endsWith('.html'))return [];
       if(entry.anchor)url.hash=entry.anchor;return [url.href];
     });
     assert.deepEqual(opened.links,expectedLinks,'Evidence links must retain exact source routes and fragments');
     await run("(()=>{const r=document.querySelector('atlas-learning-coverage').shadowRoot;r.querySelector('button[data-skill][aria-pressed=true]').click()})()");
     assert.equal(await run("document.querySelector('atlas-learning-coverage').shadowRoot.querySelectorAll('[data-coverage-detail],button[data-skill][aria-expanded=true]').length"),0);
     await until("!document.querySelector('atlas-learning-coverage').shadowRoot.querySelector('.details')");
    }
    const inline=await run("(()=>{const r=document.querySelector('atlas-learning-coverage').shadowRoot,s=r.querySelector('select');s.value='all';s.dispatchEvent(new Event('change'));const groups=[...r.querySelectorAll('.group')],a=groups[0].querySelector('[data-skill]'),b=groups[0].querySelectorAll('[data-skill]')[1],c=groups.at(-1).querySelector('[data-skill]');const valid=x=>{const p=r.querySelector('[data-coverage-detail]');return !!p&&p.parentElement===x.closest('.group')&&p===x.closest('.group').lastElementChild&&r.querySelectorAll('.details').length===1&&r.querySelectorAll('button[data-skill][aria-pressed=true]').length===1&&r.querySelectorAll('button[data-skill][aria-expanded=true]').length===1&&x.getAttribute('aria-controls')===p.id};a.click();const first=valid(a);b?.click();const within=!b||valid(b);c.click();const across=groups.length===1||valid(c);return {first,within,across,selected:c.dataset.skill}})()");
    assert.equal(inline.first,true);assert.equal(inline.within,true);assert.equal(inline.across,true);
    // Filter/search repaint retains only a still-visible selection; Escape and explicit close return focus.
    const retain=await run("(()=>{const r=document.querySelector('atlas-learning-coverage').shadowRoot,s=r.querySelector('select');s.dispatchEvent(new Event('change'));const b=r.querySelector('button[data-skill][aria-expanded=true]'),p=r.querySelector('[data-coverage-detail]');return {id:b?.dataset.skill,inline:!!p&&p.parentElement===b?.closest('.group')}})()");
    assert.deepEqual(retain,{id:inline.selected,inline:true});
    await run("document.querySelector('atlas-learning-coverage').shadowRoot.querySelector('.detail-close').focus()");
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    assert.equal(await run("document.querySelector('atlas-learning-coverage').shadowRoot.activeElement?.dataset.skill"),inline.selected);
    await until("!document.querySelector('atlas-learning-coverage').shadowRoot.querySelector('.details')");
    const closeFocus=await run("(()=>{const r=document.querySelector('atlas-learning-coverage').shadowRoot,b=r.querySelector('button[data-skill]');b.click();r.querySelector('.detail-close').click();return r.activeElement===b&&b.getAttribute('aria-expanded')==='false'})()");
    assert.equal(closeFocus,true);
    await until("!document.querySelector('atlas-learning-coverage').shadowRoot.querySelector('.details')");
    const hidden=await run("(()=>{const r=document.querySelector('atlas-learning-coverage').shadowRoot,q=r.querySelector('input'),b=r.querySelector('button[data-skill]');b.click();q.value='zzzz-no-such-skill';q.dispatchEvent(new Event('input'));return {panels:r.querySelectorAll('.details').length,pressed:r.querySelectorAll('button[data-skill][aria-pressed=true]').length}})()");
    assert.deepEqual(hidden,{panels:0,pressed:0});
    const mobileInline=await (async()=>{
      await call('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:true});
      // Reduced motion removes animation delays, without changing row placement.
      await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
      try{
        return await run("(()=>{const r=document.querySelector('atlas-learning-coverage').shadowRoot,q=r.querySelector('input');q.value='';q.dispatchEvent(new Event('input'));const b=r.querySelector('button[data-skill]');b.click();const p=r.querySelector('[data-coverage-detail]'),row=b.closest('.group'),box=p.getBoundingClientRect(),bounds=row.getBoundingClientRect(),style=getComputedStyle(p),ok=p.parentElement===row&&box.left>=bounds.left-1&&box.right<=bounds.right+1&&p.scrollWidth<=p.clientWidth+1&&style.gridColumnStart==='1';b.click();return {ok,closed:!r.querySelector('.details')}})()");
      }finally{await call('Emulation.setEmulatedMedia',{features:[]});}
    })();
    assert.deepEqual(mobileInline,{ok:true,closed:true});
    const empty=await run("(()=>{const r=document.querySelector('atlas-learning-coverage').shadowRoot;const q=r.querySelector('input');q.value='zzzz-no-such-skill';q.dispatchEvent(new Event('input'));return r.querySelectorAll('button[data-skill]').length})()");
    assert.equal(empty,0);
   }
   if(page==='students/denis_ermolaev/site/index.html'){
    if(await run("!!document.querySelector('script[data-heatmap-version=\"2\"]')"))await run("document.querySelector('[data-heatmap-legacy-toggle]').click()");
    await until("document.getElementById('map')?.dataset.mapView==='coverage'");
    const radial=await run("(()=>({cells:document.querySelectorAll('#radialMap .radial-cell').length,items:document.querySelectorAll('#catalogList .atlas-item').length,covered:[...document.querySelectorAll('#radialMap [data-coverage]')].map(e=>[e.dataset.id,e.dataset.coverage]),fresh:document.querySelectorAll('#radialMap [data-new=true]').length,center:+document.querySelector('.radial-center-primary').textContent}))()");
    assert.equal(radial.cells,catalog.ids.size);assert.equal(radial.items,catalog.ids.size);
    assert.deepEqual(Object.fromEntries(radial.covered),Object.fromEntries([...model.byId].map(([id,e])=>[id,e.relation])));
    assert.equal(radial.fresh,model.newIds.size);assert.equal(radial.center,model.byId.size);
    for(const [id,evidence] of model.byId){
      const detail=await run("(()=>{const id="+JSON.stringify(id)+",p=[...document.querySelectorAll('#radialMap .radial-cell')].find(e=>e.dataset.id===id);p.dispatchEvent(new MouseEvent('click',{bubbles:true}));return {id:document.getElementById('detailId').textContent,links:[...document.querySelectorAll('#detailEvidence a')].map(a=>a.href),status:document.getElementById('detailLevel').textContent,fill:getComputedStyle(p).fill}})()");
      assert.equal(detail.id,id);
      const expected=evidence.entries.filter(e=>/^[\w.-]+\.html$/.test(e.href)).map(e=>new URL(e.href+(e.anchor?'#'+encodeURIComponent(e.anchor):''),url).href);
      assert.deepEqual(detail.links,expected);
      const palette={historical:'rgb(156, 145, 180)',touched:'rgb(214, 189, 127)',practiced:'rgb(108, 155, 137)',assessed:'rgb(76, 129, 152)'};
      assert.equal(detail.fill,palette[evidence.relation]);
      for(const href of expected){const res=await fetch(href);assert.ok(res.ok,href);const anchor=new URL(href).hash.slice(1);if(anchor)assert.match(await res.text(),new RegExp('id=["\\\']'+anchor+'["\\\']'));}
    }
    await run("document.querySelector('#filters [data-filter=new]').click()");
    assert.equal(await run("document.querySelectorAll('#radialMap .radial-cell:not(.is-dim)').length"),model.newIds.size);
    await run("document.querySelector('#mapModes [data-map-mode=mastery]').click()");
    assert.equal(await run("document.getElementById('map').dataset.mapView"),'mastery');
    assert.equal(await run("document.querySelectorAll('#radialMap [data-coverage]').length"),0);
    assert.equal(await run("document.querySelectorAll('#radialMap .radial-cell[data-state=unknown]').length"),catalog.ids.size);
    assert.equal(await run("+document.querySelector('.radial-center-primary').textContent"),0);
    await run("document.querySelector('#mapModes [data-map-mode=coverage]').click()");
    assert.equal(await run("document.querySelectorAll('#radialMap [data-coverage]').length"),model.byId.size);
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:true});
    const layout=await run("(()=>{const map=document.getElementById('radialMap'),modes=document.getElementById('mapModes'),r=map.getBoundingClientRect();return {width:r.width,within:r.left>=-1&&r.right<=window.innerWidth+1,modes:modes.scrollWidth<=modes.clientWidth+1}})()");
    assert.ok(layout.width>0);assert.equal(layout.within,true);assert.equal(layout.modes,true);
    await run("document.getElementById('themeToggle').click()");
    assert.equal(await run("document.querySelectorAll('#radialMap [data-coverage]').length"),model.byId.size);
    await run("document.getElementById('themeToggle').click()");
    console.log('DENIS_RADIAL_COVERAGE_PASS',model.byId.size,catalog.ids.size);
   }
   console.log('PASS',page,model.byId.size+'/'+catalog.ids.size);
  }catch(error){failures.push(page+': '+error.message);console.error('FAIL',failures.at(-1));}
 }
 const chemistry=origin+'/students/xenia_klykova/chemistry/site/index.html';
 await call('Page.navigate',{url:chemistry});
 await until("document.body?.dataset.atlasHome==='chemistry'");
 const chemistryLinks=await run(`(()=>{
   const root=document.querySelector('atlas-student-home').shadowRoot;
   return [...root.querySelectorAll('article .primary')].map(a=>a.href);
 })()`);
 assert.deepEqual(chemistryLinks,await run("[...document.querySelectorAll('article.card a.primary')].map(a=>a.href)"));
 assert.ok(chemistryLinks.length>0);
 console.log('PASS chemistry archive',chemistryLinks.length);
 assert.deepEqual(failures,[],'Coverage browser failures');
 console.log('PASS: all '+report.pages+' coverage pages / '+report.students+' canonical cabinets');
}finally{
 socket?.close();chromeProcess.kill('SIGTERM');server.closeAllConnections();await new Promise(ok=>server.close(ok));
 await pause(300);try{fs.rmSync(profile,{recursive:true,force:true});}catch{}
}

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const site=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const root=path.resolve(site,'../../..');
const page=fs.readFileSync(path.join(site,'06.11.26.html'),'utf8');
const lab=fs.readFileSync(path.join(site,'06.11.26-lab.html'),'utf8');
const index=fs.readFileSync(path.join(site,'index.html'),'utf8');
const canonicalIds=new Set(JSON.parse(fs.readFileSync(path.join(site,'data/competency-catalog.json'),'utf8')).groups.flatMap(g=>g.items.map(x=>x.id)));
const map=fs.readFileSync(path.join(site,'competency-map-data-assemble.js'),'utf8');
const intent=JSON.parse(fs.readFileSync(path.join(site,'data/publication-intents/2026-11-06.json'),'utf8'));
const meta=JSON.parse(fs.readFileSync(path.join(site,'data/lessons/2026-11-06.lesson.json'),'utf8'));
test('Unique IDs and valid local links',()=>{
 for(const html of [page,lab]){
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
  assert.equal(new Set(ids).size,ids.length);
  const links=[...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map(x=>x[1]);
  for(const url of links){
   if(url.startsWith('data:')||url.startsWith('#')||/^https?:/.test(url))continue;
   const clean=url.split(/[?#]/,1)[0];
   if(clean)assert.ok(fs.existsSync(path.resolve(site,clean)),'Missing '+clean);
  }
 }
});
test('Inline scripts parse',()=>{
 for(const [name,html] of [['lesson',page],['lab',lab]]){
  const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]).filter(Boolean);
  for(const script of scripts)assert.doesNotThrow(()=>new vm.Script(script,{filename:name+'.js'}));
 }
});
test('Exactly ten source exercises and correct worked example answers',()=>{
 assert.equal(page.split('class="exercise"').length-1,10);
 assert.equal(page.split('<summary>Показать ответ</summary>').length-1,10);
 assert.ok(page.includes('0,0512')&&page.includes('0,00512'));
 assert.ok(page.includes('625/3888'));
 assert.ok(fs.existsSync(path.join(root,'students/ekaterina_gnedkova/pdf_docs/06.11.26.pdf')));
 assert.ok(fs.existsSync(path.join(root,'students/ekaterina_gnedkova/tex_docs/06.11.26.tex')));
});
test('Probability math',()=>{
 const choose=(n,k)=>{let c=1;for(let i=1;i<=k;i++)c=c*(n-i+1)/i;return Math.round(c)};
 assert.equal(choose(5,2),10);
 assert.ok(Math.abs(choose(5,2)*0.8**2*0.2**3-0.0512)<1e-12);
 assert.ok(Math.abs(choose(5,3)*(1/6)**3*(5/6)**2-125/3888)<1e-12);
 assert.ok(Math.abs(1-0.8**2-0.36)<1e-12);
});
test('Publication and competency evidence',()=>{
 assert.equal(meta.date,'2026-11-06');
 // Historical audit may append reviewed coverage without changing original publication evidence.
  for(const expected of intent.outcomes.filter(x=>x.decision==='apply')){
    const actual=meta.outcomes.find(x=>x.competencyId===expected.competencyId&&x.evidenceAnchor===expected.evidenceAnchor);
    assert.ok(actual,expected.competencyId+' original evidence missing');
    assert.equal(actual.relation,expected.relation);
    assert.deepEqual(actual.masteryClaim,expected.masteryClaim);
  }
  const originalIds=new Set(intent.outcomes.filter(x=>x.decision==='apply').map(x=>x.competencyId));
  for(const extra of meta.outcomes.filter(x=>!originalIds.has(x.competencyId))){
    assert.equal(extra.relation,'touched');
    assert.equal(extra.masteryClaim,null);
    assert.ok(page.includes('id="'+extra.evidenceAnchor+'"'),extra.evidenceAnchor);
  }
 assert.equal(meta.outcomes.every(x=>x.masteryClaim===null),true);
 assert.equal(intent.ktpMatches.length,0);
 // The latest lesson changes on every publication; historical lesson checks remain fixed.
 const records=fs.readdirSync(path.join(site,'data/lessons'))
   .filter(name=>name.endsWith('.lesson.json'))
   .map(name=>JSON.parse(fs.readFileSync(path.join(site,'data/lessons',name),'utf8')))
   .sort((a,b)=>b.date.localeCompare(a.date));
 assert.ok(records.length>0,'Missing canonical lesson metadata');
 const latest=records[0];
 const [year,month,day]=latest.date.split('-');
 const latestDate=day+'.'+month+'.'+year.slice(-2);
 assert.ok(index.includes('Последнее занятие · '+latestDate),'Latest date must match canonical metadata');
 assert.ok(index.includes('href="'+latest.materials.html+'">Открыть занятие '+latestDate),'Latest lesson CTA must match canonical metadata');
 assert.ok(index.includes('href="06.11.26.html"'));
 assert.ok(index.includes('href="28.10.26.html"'));
 for(const x of meta.outcomes){
  assert.ok(page.includes('id="'+x.evidenceAnchor+'"'));
  if(originalIds.has(x.competencyId)) assert.ok(map.includes('"'+x.competencyId+'"'));
  else assert.ok(canonicalIds.has(x.competencyId),x.competencyId);
 }
});
test('Model interface and formula are present',()=>{
 for(const id of ['n','p','k','bars','result','fixedvalue','freevalue','atleast','reset'])assert.ok(lab.includes('id="'+id+'"'));
 assert.ok(lab.includes('1-q**nn'));
 assert.ok(lab.includes('combinations(nn,kk)'));
});

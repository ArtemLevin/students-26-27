import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {LESSONS} from '../lesson-registry.js';
const site=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=rel=>fs.readFileSync(path.join(site,rel),'utf8');
const page=read('30.11.26.html'), lab=read('30.11.26-lab.html');
const intent=JSON.parse(read('data/lesson-publication-intents/2026-11-30.json'));
const metadata=JSON.parse(read('data/lessons/2026-11-30.lesson.json'));
const inline=html=>html.match(/<script>([\s\S]*?)<\/script>/)[1];

test('November 30 is unique, chronological and linked to existing materials',()=>{
  const entry=LESSONS.find(x=>x.date==='2026-11-30');
  assert.ok(entry);
  assert.equal(LESSONS.filter(x=>x.date===entry.date).length,1);
  assert.deepEqual(LESSONS.map(x=>x.date),LESSONS.map(x=>x.date).sort().reverse());
  assert.deepEqual(entry.materials,metadata.materials);
  for(const rel of Object.values(entry.materials))assert.ok(fs.existsSync(path.resolve(site,rel)),rel);
  // Preserve every original outcome while allowing reviewed additive evidence.
  const evidenceKey=o=>JSON.stringify([o.competencyId,o.evidenceAnchor,o.relation,o.masteryClaim]);
  const historical=[["oge_9_1_1","linear","practiced",null],["oge_9_1_3","linear","practiced",null],["oge_9_2_2","factoring","practiced",null],["oge_9_2_3","quadratic","practiced",null],["oge_8_3_2","identities","practiced",null],["oge_20_1_2","linear","touched",null],["oge_13_1_1","inequalities","practiced",null],["oge_13_1_2","inequalities","practiced",null],["oge_13_1_3","inequalities","practiced",null],["oge_13_1_4","inequalities","practiced",null],["oge_13_3_1","system-ineq","practiced",null],["oge_13_3_3","system-ineq","practiced",null],["oge_13_3_4","system-ineq","practiced",null],["oge_20_3_1","substitution","practiced",null],["oge_20_3_4","substitution","practiced",null],["oge_13_2_1","intervals","practiced",null],["oge_13_2_2","intervals","practiced",null],["oge_13_2_3","intervals","practiced",null],["oge_13_2_4","intervals","practiced",null],["oge_20_2_1","products","touched",null],["oge_20_2_4","products","touched",null]];
  const canonical=metadata.outcomes.map(evidenceKey);
  assert.equal(new Set(canonical).size,canonical.length,'duplicate canonical evidence');
  for(const old of historical)assert.ok(canonical.includes(JSON.stringify(old)),'historical outcome lost: '+old[0]);
  assert.deepEqual(intent.outcomes.map(evidenceKey).sort(),[...canonical].sort(),'intent and canonical evidence must agree');
  for(const outcome of metadata.outcomes)if(!historical.some(old=>JSON.stringify(old)===evidenceKey(outcome))) {
    assert.equal(outcome.relation,'touched');assert.equal(outcome.masteryClaim,null);
  }
  assert.equal(entry.outcomes.length,canonical.length);
  assert.equal(metadata.outcomes.length,intent.outcomes.length);
  for(const o of intent.outcomes){
    assert.match(page,new RegExp('id="'+o.evidenceAnchor+'"'));
    assert.equal(o.masteryClaim,null);
    assert.ok(['touched','practiced'].includes(o.relation));
  }
  assert.ok(metadata.outcomes.every(o=>o.masteryClaim===null));
});

test('twenty exercises have twenty answers; scripts parse and links resolve',()=>{
  const practice=page.split('id="practice"')[1].split('id="selfcheck"')[0];
  assert.equal((practice.match(/<summary>Показать ответ<\/summary>/g)||[]).length,20);
  assert.equal((practice.match(/<li>/g)||[]).length,20);
  for(const html of [page,lab]){
    const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
    assert.equal(new Set(ids).size,ids.length);
    for(const [,href] of html.matchAll(/href="([^"]+)"/g)){
      const [file,anchor]=href.split('#');
      const target=file?path.resolve(site,file):null;
      if(target)assert.ok(fs.existsSync(target),href);
      if(anchor&&(!file||file.endsWith('.html'))&&!file?.endsWith('-lab.html')){
        assert.ok((target?fs.readFileSync(target,'utf8'):html).includes('id="'+anchor+'"'),href);
      }
    }
    new vm.Script(inline(html));
    assert.match(html,/prefers-reduced-motion/);
    assert.match(html,/@media print/);
  }
});

class Element{
  constructor(tag='div'){this.tag=tag;this.children=[];this.attrs={};this.dataset={};this.value='';this.textContent='';this.events={};}
  setAttribute(k,v){this.attrs[k]=String(v)}
  append(n){this.children.push(n)}
  replaceChildren(){this.children=[]}
  addEventListener(k,fn){this.events[k]=fn}
}
test('quadratic laboratory agrees with independent sign and boundary oracle for all 1064 control combinations',()=>{
  const elements=new Map(), get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id)};
  const document={documentElement:new Element(),getElementById:get,createElementNS:(_,tag)=>new Element(tag),querySelectorAll:()=>[]};
  const ctx=vm.createContext({document,location:{hash:''},localStorage:{getItem:()=>null,setItem(){}},matchMedia:()=>({matches:false}),addEventListener(){}});
  new vm.Script(inline(lab)).runInContext(ctx);
  const fmt=x=>String(x).replace('-','−');
  for(const a of [-1,1])for(let h=-3;h<=3;h++)for(let k=-9;k<=9;k++)for(const op of ['>','>=','<','<=']){
    for(const [id,v] of Object.entries({a,h,k,op,probe:0}))get(id).value=String(v);
    vm.runInContext('redraw()',ctx);
    const q=-k/a, closed=op.includes('='), wantPositive=op.startsWith('>');
    const count=q<0?0:q===0?1:2;
    const signs=count===0?[a]:count===1?[a,a]:[a,-a,a];
    const children=get('signs').children, circles=children.filter(x=>x.tag==='circle');
    const chosen=children.filter(x=>x.attrs.class==='chosen');
    assert.equal(circles.length,count);
    assert.ok(circles.every(x=>x.attrs.class===(closed?'closed':'open')));
    assert.equal(chosen.length,signs.filter(x=>(x>0)===wantPositive).length);
    const result=get('answer').textContent;
    const outside=(a>0)===wantPositive;
    let expected;
    if(count===0)expected=outside?'ℝ':'∅';
    else if(count===1){
      expected=outside?(closed?'(−∞; +∞)':'(−∞; '+fmt(h)+') ∪ ('+fmt(h)+'; +∞)'):(closed?'{'+fmt(h)+'}':'∅');
    }else{
      const d=Math.sqrt(q);
      const left=Number.isInteger(d)?fmt(h-d):(h===0?'−√'+q:fmt(h)+'−√'+q);
      const right=Number.isInteger(d)?fmt(h+d):(h===0?'√'+q:fmt(h)+'+√'+q);
      expected=outside?'(−∞; '+left+(closed?']':')')+' ∪ '+(closed?'[':'(')+right+'; +∞)':(closed?'[':'(')+left+'; '+right+(closed?']':')');
    }
    assert.equal(result,expected,JSON.stringify({a,h,k,op}));
  }
});

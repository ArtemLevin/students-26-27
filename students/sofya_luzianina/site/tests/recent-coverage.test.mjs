import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {cumulativeCoverage as coverage} from '../../../../shared/student-dashboard/learning-coverage.js';

const js=fs.readFileSync(new URL('../heatmap.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const registry=fs.readFileSync(new URL('../lesson-registry.js',import.meta.url),'utf8');
const records=JSON.parse(registry.slice(registry.indexOf('['),registry.indexOf('];')+1));
test('all lessons: deduplicate without promoting mastery',()=>{
 const snapshot=records.filter(x=>x.date<='2026-11-27');
 const result=coverage(snapshot);
 assert.deepEqual(Array.from(result.recent,x=>x.date),['2026-11-27','2026-11-25','2026-11-20','2026-11-16']);
 // Historical evidence can expand coverage but must preserve every original relation.
 const baseline={"dynamics_03":"practiced","dynamics_05":"practiced","dynamics_08":"practiced","dynamics_09":"practiced","dynamics_11":"practiced","dynamics_12":"practiced","dynamics_06":"practiced","statics_08":"touched","kinematics_15":"practiced","kinematics_16":"practiced","kinematics_17":"practiced","dynamics_04":"touched","dynamics_14":"touched","dynamics_15":"practiced","kinematics_03":"practiced","kinematics_08":"practiced","kinematics_09":"practiced","kinematics_12":"practiced","energy_03":"touched","energy_11":"practiced","kinematics_02":"practiced","kinematics_04":"practiced","kinematics_05":"practiced","kinematics_10":"practiced","kinematics_14":"practiced"};
 const rank={touched:1,practiced:2,assessed:3};
 const expected=new Map();
 for(const row of snapshot)for(const o of row.outcomes){
  if(!rank[o.relation]||!o.competencyId||!o.evidenceAnchor)continue;
  if(!expected.has(o.competencyId)||rank[o.relation]>rank[expected.get(o.competencyId)])expected.set(o.competencyId,o.relation);
 }
 assert.deepEqual([...result.byId].map(([id,v])=>[id,v.relation]).sort(),[...expected].sort());
 for(const [id,relation] of Object.entries(baseline))assert.ok(rank[result.byId.get(id)?.relation]>=rank[relation],id);
 assert.equal(result.byId.get('dynamics_12').entries.length,2);
 assert.equal(result.byId.get('dynamics_06').entries.length,2);
 const earlier=new Set(snapshot.filter(x=>x.date<'2026-11-27').flatMap(x=>x.outcomes.filter(o=>rank[o.relation]&&o.competencyId&&o.evidenceAnchor).map(o=>o.competencyId)));
 assert.deepEqual([...result.newIds].sort(),[...expected.keys()].filter(id=>!earlier.has(id)).sort());
 assert.equal(result.byId.has('kinematics_02'),true);
 for(const entry of [...result.byId.values()].flatMap(x=>x.entries)){
  const source=fs.readFileSync(new URL('../'+entry.href,import.meta.url),'utf8');
  assert.match(source,new RegExp('id=["\\\']'+entry.anchor+'["\\\']'));
 }
});
test('coverage handles ordering, duplicates, assessed evidence and empty history',()=>{
 const out=(relation,competencyId='x')=>({relation,competencyId,evidenceAnchor:'anchor'});
 const record=(date,outcomes)=>({date,title:date,href:'27.11.26.html',outcomes});
 const data=[record('2026-11-01',[out('practiced','old')]),record('2026-11-23',[out('assessed')]),record('2026-11-24',[out('practiced'),out('practiced')]),record('2026-11-25',[out('touched'),out('touched','y')])];
 const result=coverage(data);
 assert.equal(result.byId.get('x').relation,'assessed');
 assert.equal(result.byId.get('x').entries.length,3);
 assert.equal(result.byId.has('old'),true);
 assert.equal(coverage([]).byId.size,0);
 assert.equal(data[0].date,'2026-11-01');
 assert.equal(result.newIds.has('y'),true);
 assert.equal(result.newIds.has('x'),false);
 const next=coverage([...data,record('2026-11-26',[out('practiced','z'),out('touched','x')])]);
 assert.equal(next.byId.size,result.byId.size+1);
 assert.equal(next.byId.get('x').relation,'assessed');
 assert.equal(next.newIds.has('z'),true);
 assert.equal(next.newIds.has('y'),false);
 assert.equal(next.byId.has('old'),true);
});
test('coverage and mastery UI remain separate',()=>{
 for(const filter of ['covered','covered-practiced','covered-touched','new-latest'])assert.ok(html.includes('data-filter="'+filter+'"'));
 assert.ok(html.includes('id="coverageSummary"'));
 assert.ok(js.includes("authority.levels[id]"));
 assert.ok(js.includes("node.setAttribute('data-coverage'"));
 assert.ok(js.includes("levelOf(item.id)===null?'unassessed'"));
});

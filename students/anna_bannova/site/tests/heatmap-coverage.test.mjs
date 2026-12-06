import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {cumulativeCoverage,normalizeCoverageCatalog} from '../../../../shared/student-dashboard/learning-coverage.js';
import {LESSONS} from '../lesson-registry.js';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('Anna radial heatmap derives coverage from all published lessons and preserves mastery separately',()=>{
 const sandbox={window:{}};vm.runInNewContext(read('competency-map-data.js'),sandbox);
 const catalog=normalizeCoverageCatalog(sandbox.window.COMPETENCY_MAP_DATA);
 const model=cumulativeCoverage(LESSONS,{knownIds:catalog.ids});
 const metadata=fs.readdirSync(new URL('../data/lessons/',import.meta.url)).filter(n=>n.endsWith('.lesson.json')).map(n=>JSON.parse(read('data/lessons/'+n)));
 assert.equal(model.recent.length,metadata.length);
 for(const lesson of metadata){const actual=LESSONS.find(l=>l.date===lesson.date);assert.ok(actual);assert.deepEqual(actual.outcomes.map(o=>[o.competencyId,o.relation,o.evidenceAnchor]),lesson.outcomes.map(o=>[o.competencyId,o.relation,o.evidenceAnchor]));}
 assert.equal(model.unlinked,0);
 // Compute expected coverage independently from current canonical metadata, rather than a stale December 2 snapshot.
 const ranks={touched:1,practiced:2,assessed:3};
 const expected=new Map();
 for(const lesson of metadata)for(const o of lesson.outcomes||[]){
   if(!catalog.ids.has(o.competencyId)||!ranks[o.relation]||!o.evidenceAnchor)continue;
   const prev=expected.get(o.competencyId);
   if(!prev||ranks[o.relation]>ranks[prev])expected.set(o.competencyId,o.relation);
 }
 assert.deepEqual([...model.byId].map(([id,e])=>[id,e.relation]).sort(),[...expected].sort());
 const latest=metadata.map(l=>l.date).sort().at(-1);
 const earlier=new Set(metadata.filter(l=>l.date!==latest).flatMap(l=>(l.outcomes||[]).filter(o=>ranks[o.relation]&&o.evidenceAnchor).map(o=>o.competencyId)));
 assert.deepEqual([...model.newIds].sort(),[...expected.keys()].filter(id=>!earlier.has(id)).sort());
 const mastery=JSON.parse(read('data/mastery-state.json'));assert.equal(Object.keys(mastery.levels).length,3);assert.equal(mastery.levels.calc_09.level,2);assert.equal(mastery.levels.calc_10.level,3);assert.equal(mastery.levels.expr_12.level,3);
 const html=read('index.html');assert.match(html,/mode:'coverage'/);assert.match(html,/cumulativeCoverage\(app\.lessons/);assert.match(html,/data-map-mode="confirmed"/);assert.match(html,/app\.coverage\.newIds\.has\(item\.id\)/);assert.match(html,/contract\.competencies\.mastery/);
});

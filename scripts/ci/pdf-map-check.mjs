// Run in a separate Node process. Capture states from the production renderer,
// without a browser, network requests or execution of dashboard bundles.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {loadJson,resolveStudentContractPath} from '../../pipeline/student/contract.mjs';
import {loadLessonRegistry,loadCompetencyCatalog} from '../../pipeline/student/publication-contract.mjs';
import {cumulativeCoverage,normalizeCoverageCatalog} from '../../shared/student-dashboard/learning-coverage.js';
import {readMastery,renderUnifiedHeatmap} from '../../shared/student-dashboard/heatmap-v2.js';

const student=process.argv[2];
assert.match(student,/^[a-z0-9_]+$/);
const contract=loadJson(path.join('students',student,'student-contract.json'));
const file=ref=>resolveStudentContractPath(process.cwd(),student,ref);
const raw=loadCompetencyCatalog(file(contract.competencies.catalog)).data;
const catalog=normalizeCoverageCatalog(raw);
const lessons=loadLessonRegistry(file(contract.lessons.registry));
const model=cumulativeCoverage(lessons,{knownIds:catalog.ids,includeLegacy:true});
// Legacy module authorities here are literal data. Never import arbitrary JS.
function authority(source){
  if(source.endsWith('.json'))return loadJson(source);
  const match=/^\s*export const mastery\s*=\s*(\{[\s\S]*\})\s*;\s*export default mastery;\s*$/.exec(fs.readFileSync(source,'utf8'));
  assert.ok(match,'Expected a literal mastery data module');
  return {version:1,studentId:student,levels:JSON.parse(match[1])};
}
const levels=readMastery(authority(file(contract.competencies.mastery)),student,catalog.ids);

// Only attributes, children and button callbacks are needed for data parity.
class Element {
  attrs={}; dataset={}; children=[]; events={}; style={setProperty(){}}; value='';
  setAttribute(key,value){this.attrs[key]=String(value);}
  addEventListener(key,callback){this.events[key]=callback;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  *walk(){yield this;for(const child of this.children)if(child instanceof Element)yield* child.walk();}
}
globalThis.document={createTextNode:text=>text,createElement:()=>new Element(),createElementNS:()=>new Element()};
const host={shadowRoot:new Element(),dataset:{}};
renderUnifiedHeatmap(host,model,catalog,null,levels,raw);
function select(key,value){
  const button=[...host.shadowRoot.walk()].find(n=>n.attrs['data-heatmap-'+key]===value);
  button.events.click();
  assert.equal(host.dataset[key],value);
}
for(const mode of ['coverage','mastery']){
  select('mode',mode);
  for(const view of ['radial','matrix']){
    select('view',view);
    const key=view==='radial'?'data-radial-skill':'data-skill';
    const nodes=[...host.shadowRoot.walk()].filter(n=>n.attrs[key]);
    assert.deepEqual(new Set(nodes.map(n=>n.attrs[key])),catalog.ids);
    assert.equal(nodes.length,catalog.ids.size);
    for(const node of nodes){
      const id=node.attrs[key];
      const expected=mode==='coverage'?model.byId.get(id)?.relation:levels.get(id)?.level;
      assert.equal(node.dataset.state,String(expected??'none'),view+' '+mode+' '+id);
    }
  }
}
console.log('radial + matrix: '+catalog.ids.size+' skills, '+model.byId.size+' covered, '+levels.size+' rated');

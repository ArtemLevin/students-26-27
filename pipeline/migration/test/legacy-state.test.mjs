import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {ROOT} from '../inventory-students.mjs';
import {inspectLegacyLearningState} from '../legacy/inspect-learning-state.mjs';
import {createLegacySandbox,executeLegacyFile,executeLegacySource} from '../legacy/sandbox.mjs';
import {parseArgs as parseInspectArgs} from '../inspect-legacy-state.mjs';

function write(file,content=''){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,content);
}
function fixture(studentId='demo_student'){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'legacy-state-'));
  const site=path.join(root,'students',studentId,'site');
  write(path.join(site,'index.html'),'<!doctype html>');
  write(path.join(site,'design.json'),'{}');
  write(path.join(site,'dashboard.js'),'export {};');
  write(path.join(site,'lesson-registry.js'),'export const LESSONS=[];');
  return {root,studentId,site};
}
function catalog(ids=['a','b']){
  return `window.COMPETENCY_MAP_DATA={groups:[{id:'g',name:'Group',items:${JSON.stringify(ids.map(id=>({id,title:id.toUpperCase()})))} }]};\n`;
}

test('literal teacherSeed becomes repository mastery and preserves explicit zero',()=>{
  const x=fixture();
  write(path.join(x.site,'competency-map-data.js'),catalog());
  write(
    path.join(x.site,'competence-config.js'),
    "(()=>{const teacherSeed={a:2,b:0};window.STUDENT_COMPETENCE_CONFIG={teacherSeed};})();\n"
  );
  const report=inspectLegacyLearningState(x);
  assert.equal(report.catalog.count,2);
  assert.equal(report.automaticEligible,true);
  assert.deepEqual(
    report.mastery.resolved.map(item=>[item.competencyId,item.level,item.sourceKind]),
    [['a',2,'teacher-seed'],['b',0,'teacher-seed']]
  );
});

test('teacherMastery explicitly overrides computed teacherSeed provenance',()=>{
  const x=fixture();
  write(path.join(x.site,'competency-map-data.js'),catalog());
  write(
    path.join(x.site,'competence-config.js'),
    "(()=>{const teacherMastery={a:3};const lessons=[{ids:['a','b']}];const teacherSeed={};for(const lesson of lessons)for(const id of lesson.ids)teacherSeed[id]=2;Object.assign(teacherSeed,teacherMastery);window.STUDENT_COMPETENCE_CONFIG={teacherSeed};})();\n"
  );
  const report=inspectLegacyLearningState(x);
  const a=report.mastery.resolved.find(item=>item.competencyId==='a');
  const b=report.mastery.resolved.find(item=>item.competencyId==='b');
  assert.equal(a.level,3);
  assert.equal(a.sourceKind,'teacher-mastery');
  assert.equal(a.sourceSymbol,'teacherMastery');
  assert.equal(b.level,2);
  assert.equal(b.sourceKind,'teacher-seed');
  assert.equal(report.mastery.conflicts.length,0);
});

test('baselineLevels transported through teacherSeed are treated as an alias, not duplicate mastery',()=>{
  const x=fixture();
  write(
    path.join(x.site,'competency-map-data.js'),
    "(()=>{const groups=[{id:'g',items:[{id:'a',title:'A'},{id:'b',title:'B'}]}];const baselineLevels={a:2,b:0};window.COMPETENCY_MAP_DATA={groups,baselineLevels};})();\n"
  );
  write(
    path.join(x.site,'competence-config.js'),
    "(()=>{const data=window.COMPETENCY_MAP_DATA;window.STUDENT_COMPETENCE_CONFIG={teacherSeed:data.baselineLevels};})();\n"
  );
  const report=inspectLegacyLearningState(x);
  assert.equal(report.mastery.claims.length,2);
  assert.equal(report.diagnostics.aliases.length,1);
  assert.equal(report.diagnostics.aliases[0].targetKind,'baseline-levels');
  assert.ok(report.mastery.resolved.every(item=>item.sourceKind==='baseline-levels'));
});

test('mastery-authority wrapper is indirect when it reuses dashboard-data levels',()=>{
  const x=fixture();
  write(path.join(x.site,'competency-map-data.js'),catalog(['a']));
  write(
    path.join(x.site,'dashboard-data.js'),
    "(()=>{const levels={a:3};window.__teacherLevels=levels;})();\n"
  );
  write(
    path.join(x.site,'mastery-authority.js'),
    "(()=>{const teacherLevels=window.__teacherLevels||{};window.__authoritySeen=teacherLevels;})();\n"
  );
  const report=inspectLegacyLearningState(x);
  assert.equal(report.mastery.claims.length,1);
  assert.equal(report.mastery.resolved[0].sourceKind,'dashboard-data');
  assert.equal(report.diagnostics.indirectSources.length,1);
  assert.equal(report.diagnostics.indirectSources[0].sourceKind,'mastery-authority');
});

test('empty stage04 mastery source is valid and does not invent claims',()=>{
  const x=fixture();
  write(path.join(x.site,'competency-map-data.js'),catalog(['a']));
  write(path.join(x.site,'stage04-mastery.js'),'export const stage04Mastery={};\n');
  const report=inspectLegacyLearningState(x);
  assert.equal(report.mastery.claims.length,0);
  assert.equal(report.mastery.resolved.length,0);
  assert.equal(report.automaticEligible,true);
});

test('dynamically constructed baselineLevels are extracted after execution',()=>{
  const x=fixture();
  write(
    path.join(x.site,'competency-map-data.js'),
    "(()=>{const groups=[{id:'g',items:[{id:'a',title:'A'},{id:'b',title:'B'}]}];const baselineLevels=Object.fromEntries(groups.flatMap(g=>g.items.map(item=>[item.id,0])));baselineLevels.a=2;window.CUSTOM_COMPETENCY_DATA={groups,baselineLevels};})();\n"
  );
  const report=inspectLegacyLearningState(x);
  assert.deepEqual(
    report.mastery.resolved.map(item=>[item.competencyId,item.level]),
    [['a',2],['b',0]]
  );
  assert.equal(report.catalog.count,2);
});

test('different authoritative levels create a conflict instead of taking max',()=>{
  const x=fixture();
  write(path.join(x.site,'competency-map-data.js'),catalog(['a']));
  write(
    path.join(x.site,'competence-config.js'),
    "(()=>{const teacherSeed={a:2};window.STUDENT_COMPETENCE_CONFIG={teacherSeed};})();\n"
  );
  write(path.join(x.site,'stage04-mastery.js'),'export const stage04Mastery={a:3};\n');
  const report=inspectLegacyLearningState(x);
  assert.equal(report.automaticEligible,false);
  assert.equal(report.mastery.resolved.length,0);
  assert.equal(report.mastery.conflicts.length,1);
  assert.deepEqual(
    report.mastery.conflicts[0].claims.map(item=>item.level).sort(),
    [2,3]
  );
});

test('equal independent claims resolve once while retaining secondary provenance',()=>{
  const x=fixture();
  write(path.join(x.site,'competency-map-data.js'),catalog(['a']));
  write(
    path.join(x.site,'competence-config.js'),
    "(()=>{const teacherSeed={a:2};window.STUDENT_COMPETENCE_CONFIG={teacherSeed};})();\n"
  );
  write(path.join(x.site,'stage04-mastery.js'),'export const stage04Mastery={a:2};\n');
  const report=inspectLegacyLearningState(x);
  assert.equal(report.automaticEligible,true);
  assert.equal(report.mastery.resolved.length,1);
  assert.equal(report.mastery.resolved[0].sourceKind,'stage04-mastery');
  assert.equal(report.mastery.resolved[0].alsoDeclaredBy.length,1);
});

test('mastery IDs absent from catalog are reported as orphan claims',()=>{
  const x=fixture();
  write(path.join(x.site,'competency-map-data.js'),catalog(['a']));
  write(
    path.join(x.site,'competence-config.js'),
    "(()=>{const teacherSeed={missing_skill:2};window.STUDENT_COMPETENCE_CONFIG={teacherSeed};})();\n"
  );
  const report=inspectLegacyLearningState(x);
  assert.equal(report.automaticEligible,false);
  assert.equal(report.diagnostics.orphanClaims.length,1);
  assert.equal(report.diagnostics.orphanClaims[0].competencyId,'missing_skill');
});

test('embedded legacyUrl catalog is extracted from inline groups without using item levels as mastery',()=>{
  const x=fixture();
  write(
    path.join(x.site,'competence-config.js'),
    "(()=>{const teacherSeed={a:2};window.STUDENT_COMPETENCE_CONFIG={teacherSeed,legacyUrl:'legacy.html'};})();\n"
  );
  write(
    path.join(x.site,'legacy.html'),
    "<!doctype html><script>const groups=[{id:'g',items:[{id:'a',title:'A',level:4},{id:'b',title:'B',level:3}]}];</script>"
  );
  const report=inspectLegacyLearningState(x);
  assert.equal(report.catalog.count,2);
  assert.equal(report.mastery.claims.length,1);
  assert.equal(report.mastery.resolved[0].competencyId,'a');
  assert.equal(report.mastery.resolved[0].level,2);
  assert.equal(report.catalog.sourcePath,'site/legacy.html');
});

test('document.write learning-data loader executes local scripts in browser order',()=>{
  const x=fixture('document_write_loader_fixture');
  write(
    path.join(x.site,'competency-map-data.js'),
    "document.write('<script src=\"catalog-part.js?v=1\"><\\/script>');document.write('<script src=\"catalog-assemble.js?v=1\"><\\/script>');\n"
  );
  write(
    path.join(x.site,'catalog-part.js'),
    "window.__defs=[{id:'g',name:'G',items:[{id:'a',title:'A'}]}];\n"
  );
  write(
    path.join(x.site,'catalog-assemble.js'),
    "window.COMPETENCY_MAP_DATA={groups:window.__defs};\n"
  );

  const report=inspectLegacyLearningState(x);
  assert.equal(report.catalog?.count,1);
  assert.equal(report.catalog?.ids[0],'a');
  assert.deepEqual(
    report.diagnostics.scriptDependencies.map(item=>item.sourcePath),
    ['site/catalog-part.js','site/catalog-assemble.js']
  );
  assert.equal(report.automaticEligible,true);
});

test('document.write learning-data loader fails closed on path traversal',()=>{
  const x=fixture('document_write_escape_fixture');
  write(
    path.join(x.site,'competency-map-data.js'),
    "document.write('<script src=\"../../escape.js\"><\\/script>');\n"
  );

  const report=inspectLegacyLearningState(x);
  assert.ok(
    report.diagnostics.warnings.some(
      item=>item.type==='document-write-script-outside-student'
    )
  );
  assert.equal(report.automaticEligible,false);
});

test('real Ekaterina Gnedkova split catalog resolves full catalog and explicit baseline mastery',()=>{
  const x=fixture('ekaterina_gnedkova_split_fixture');
  for(const name of [
    'competency-map-data.js',
    'competency-map-data-part-1.js',
    'competency-map-data-part-2.js',
    'competency-map-data-part-3.js',
    'competency-map-data-part-4.js',
    'competency-map-data-assemble.js',
    'mastery-authority.js',
    'index.html'
  ]){
    write(
      path.join(x.site,name),
      fs.readFileSync(
        path.join(ROOT,'students','ekaterina_gnedkova','site',name),
        'utf8'
      )
    );
  }

  const report=inspectLegacyLearningState({root:x.root,studentId:x.studentId});
  const vector=report.mastery.resolved.find(item=>item.competencyId==='ege27_02_001');
  const untouched=report.mastery.resolved.find(item=>item.competencyId==='ege27_01_001');

  assert.equal(report.catalog?.count,369);
  assert.equal(report.mastery.resolved.length,369);
  assert.equal(vector?.level,3);
  assert.equal(untouched?.level,0);
  assert.ok(report.mastery.resolved.every(item=>item.sourceKind==='mastery-authority'));
  assert.equal(report.mastery.conflicts.length,0);
  assert.deepEqual(report.diagnostics.orphanClaims,[]);
  assert.equal(
    report.diagnostics.scriptDependencies.filter(
      item=>item.parentSourcePath==='site/competency-map-data.js'
    ).length,
    5
  );
  assert.equal(report.automaticEligible,true);
});

test('sandbox hides host process, require and fetch and disables string code generation',()=>{
  const sandbox=createLegacySandbox();
  executeLegacySource({
    sandbox,
    label:'security-fixture.js',
    source:"window.__security={processType:typeof process,requireType:typeof require,fetchType:typeof fetch,now:Date.now(),random:Math.random()};"
  });
  assert.deepEqual(
    JSON.parse(JSON.stringify(sandbox.window.__security)),
    {
      processType:'undefined',
      requireType:'undefined',
      fetchType:'undefined',
      now:Date.parse('2026-10-01T00:00:00Z'),
      random:0.5
    }
  );
  assert.throws(
    ()=>executeLegacySource({
      sandbox,
      label:'codegen-fixture.js',
      source:"Function('return 1')();"
    }),
    /Code generation from strings disallowed/
  );
});

test('inspection is deterministic across repeated runs',()=>{
  const x=fixture();
  write(path.join(x.site,'competency-map-data.js'),catalog(['a']));
  write(
    path.join(x.site,'competence-config.js'),
    "(()=>{const teacherSeed={a:2};window.STUDENT_COMPETENCE_CONFIG={teacherSeed};})();\n"
  );
  assert.deepEqual(
    inspectLegacyLearningState(x),
    inspectLegacyLearningState(x)
  );
});

test('inspect CLI parser is read-only and explicit',()=>{
  const parsed=parseInspectArgs(['demo_student','--json']);
  assert.equal(parsed.studentId,'demo_student');
  assert.equal(parsed.json,true);
  assert.throws(()=>parseInspectArgs([]),/studentId is required/);
  assert.throws(()=>parseInspectArgs(['a','b']),/Unexpected argument/);
});

test('real Kirill legacy source format preserves explicit teacherMastery overrides and is migration-eligible',()=>{
  const x=fixture('kirill_legacy_fixture');
  for(const name of ['competency-map-data.js','competence-config.js']){
    write(
      path.join(x.site,name),
      fs.readFileSync(
        path.join(ROOT,'students','kirill_zinoviev','site',name),
        'utf8'
      )
    );
  }
  const report=inspectLegacyLearningState({root:x.root,studentId:x.studentId});
  const item=report.mastery.resolved.find(entry=>entry.competencyId==='fractions_16');
  assert.ok(report.catalog?.count>0);
  assert.equal(item?.level,3);
  assert.equal(item?.sourceKind,'teacher-mastery');
  assert.equal(report.mastery.conflicts.length,0);
  assert.equal(report.diagnostics.orphanClaims.length,0);
  assert.equal(report.automaticEligible,true);
});

test('real Volodia competence-config format detects baselineLevels→teacherSeed alias',()=>{
  const x=fixture('volodia_legacy_fixture');
  write(
    path.join(x.site,'competency-map-data.js'),
    "window.COMPETENCY_MAP_DATA={storageNamespace:'volodia-oge-physics-v1',groups:[{id:'g',name:'G',items:[{id:'kin_01',title:'Kinematics'}]}],baselineLevels:{kin_01:2},evidence:{},topicMaterials:{}};\n"
  );
  write(
    path.join(x.site,'competence-config.js'),
    fs.readFileSync(
      path.join(ROOT,'students','volodia_khachaturian','site','competence-config.js'),
      'utf8'
    )
  );
  const report=inspectLegacyLearningState({root:x.root,studentId:x.studentId});
  assert.equal(report.catalog?.count,1);
  assert.ok(report.diagnostics.aliases.some(item=>item.targetKind==='baseline-levels'));
  assert.equal(report.mastery.conflicts.length,0);
});

test('real Nikol legacy sources resolve dashboard-data mastery and indirect authority after v2 migration',()=>{
  const x=fixture('nikol_legacy_fixture');
  for(const name of ['dashboard-data.js','mastery-authority.js','index-original.html']){
    write(
      path.join(x.site,name),
      fs.readFileSync(
        path.join(ROOT,'students','nikol_sarkisyants','site',name),
        'utf8'
      )
    );
  }
  const report=inspectLegacyLearningState({root:x.root,studentId:x.studentId});
  assert.equal(report.catalog?.count,284);
  assert.equal(report.mastery.resolved.length,103);
  assert.ok(report.mastery.resolved.every(item=>item.sourceKind==='dashboard-data'));
  assert.ok(report.diagnostics.indirectSources.some(item=>item.sourceKind==='mastery-authority'));
  assert.equal(report.mastery.conflicts.length,0);
  assert.deepEqual(report.diagnostics.orphanClaims,[]);
  assert.equal(report.automaticEligible,true);
});

test('real Sofya legacy sources resolve their embedded competency catalog and stay migration-eligible',()=>{
  const x=fixture('sofya_legacy_fixture');
  for(const name of ['competence-config.js','index-19.08.26-base.html']){
    write(
      path.join(x.site,name),
      fs.readFileSync(
        path.join(ROOT,'students','sofya_kalney','site',name),
        'utf8'
      )
    );
  }
  const report=inspectLegacyLearningState({root:x.root,studentId:x.studentId});
  assert.equal(report.catalog?.count,324);
  assert.equal(report.mastery.resolved.length,29);
  assert.equal(report.mastery.conflicts.length,0);
  assert.deepEqual(report.diagnostics.orphanClaims,[]);
  assert.equal(report.automaticEligible,true);
});


test('real Timofey legacy sources apply the runtime EGE-2027 catalog transform and stay migration-eligible',()=>{
  const x=fixture('timofey_legacy_fixture');
  for(const name of ['competence-config.js','dashboard.js','index-legacy.html']){
    write(
      path.join(x.site,name),
      fs.readFileSync(
        path.join(ROOT,'students','timofey','site',name),
        'utf8'
      )
    );
  }
  const report=inspectLegacyLearningState({root:x.root,studentId:x.studentId});
  const ids=new Set(report.catalog?.ids||[]);
  assert.ok(report.catalog?.count>0);
  assert.ok(report.mastery.resolved.length>0);
  assert.equal(report.mastery.conflicts.length,0);
  assert.deepEqual(report.diagnostics.orphanClaims,[]);
  for(const id of [
    'ege2027_t17_analysis',
    'ege2027_t17_constraints',
    'ege2027_t17_interpretation',
    'ege2027_t17_optimization',
    'ege2027_t17_relations',
    'ege2027_t17_variables'
  ])assert.equal(ids.has(id),true,id);
  assert.ok(
    report.diagnostics.catalogTransforms.some(item=>item.transform==='ege-profile-2027')
  );
  assert.equal(report.automaticEligible,true);
});

test('real Xenia legacy sources reconcile EGE-2027 mastery and stay migration-eligible',()=>{
  const x=fixture('xenia_legacy_fixture');
  for(const name of ['competence-config.js','dashboard.js','index-base-2026-07-29.html']){
    write(
      path.join(x.site,name),
      fs.readFileSync(
        path.join(ROOT,'students','xenia_klykova','site',name),
        'utf8'
      )
    );
  }
  const report=inspectLegacyLearningState({root:x.root,studentId:x.studentId});
  const variance=report.mastery.resolved.find(item=>item.competencyId==='ege2027_t6_variance');
  const stddev=report.mastery.resolved.find(item=>item.competencyId==='ege2027_t6_stddev');
  assert.equal(variance?.level,2);
  assert.equal(stddev?.level,2);
  assert.equal(report.mastery.resolved.some(item=>item.competencyId==='t11_other'),false);
  assert.equal(report.mastery.conflicts.length,0);
  assert.deepEqual(report.diagnostics.orphanClaims,[]);
  assert.ok(
    report.diagnostics.catalogTransforms.some(item=>item.transform==='ege-profile-2027')
  );
  assert.equal(report.automaticEligible,true);
});

test('inline index mastery mutation fails closed instead of producing a false-ready source',()=>{
  const x=fixture('inline_mastery_fixture');
  write(path.join(x.site,'competency-map-data.js'),catalog(['a']));
  write(
    path.join(x.site,'index.html'),
    "<!doctype html><script>const data=window.COMPETENCY_MAP_DATA;const item=data.groups[0].items[0];item.level=Math.max(Number(item.level)||0,3);</script>"
  );
  const report=inspectLegacyLearningState(x);
  const warning=report.diagnostics.warnings.find(
    item=>item.type==='inline-mastery-mutation-unresolved'
  );
  assert.ok(warning);
  assert.equal(warning.sourcePath,'site/index.html');
  assert.equal(report.automaticEligible,false);
});

test('real Kristina source is eligible after inline repository mastery reconciliation',{skip:!fs.existsSync(path.join(ROOT,'students','kristina')) && 'Retired cabinet snapshot'},()=>{
  const x=fixture('kristina_inline_fixture');
  for(const name of ['competency-map-data.js','mastery-authority.js','index.html']){
    write(
      path.join(x.site,name),
      fs.readFileSync(path.join(ROOT,'students','kristina','site',name),'utf8')
    );
  }
  const report=inspectLegacyLearningState(x);
  assert.equal(report.catalog?.count,360);
  assert.equal(report.mastery.resolved.length,360);
  assert.equal(
    report.diagnostics.warnings.some(
      item=>item.type==='inline-mastery-mutation-unresolved'
    ),
    false
  );
  assert.equal(report.automaticEligible,true);
});

test('real Sofya Khomenko source externalizes dated inline mastery into explicit authority',()=>{
  const x=fixture('sofya_khomenko_reconciled_fixture');
  for(const name of ['competency-map-data.js','mastery-authority.js','index.html']){
    write(
      path.join(x.site,name),
      fs.readFileSync(path.join(ROOT,'students','sofya_khomenko','site',name),'utf8')
    );
  }

  const index=fs.readFileSync(
    path.join(ROOT,'students','sofya_khomenko','site','index.html'),
    'utf8'
  );
  assert.ok(index.indexOf('competency-map-data.js')<index.indexOf('mastery-authority.js'));
  assert.ok(index.indexOf('mastery-authority.js')<index.indexOf('competency-map.js'));
  assert.equal(/item\\.level\\s*=/.test(index),false);

  const report=inspectLegacyLearningState(x);
  const levelCounts=report.mastery.resolved.reduce((counts,item)=>{
    counts[item.level]=(counts[item.level]||0)+1;
    return counts;
  },{});

  assert.equal(report.catalog?.count,343);
  assert.equal(report.mastery.resolved.length,343);
  assert.deepEqual(levelCounts,{0:283,2:60});
  assert.ok(report.mastery.resolved.every(item=>
    item.sourceKind==='mastery-authority'&&
    item.sourcePath==='site/mastery-authority.js'
  ));
  assert.equal(report.mastery.conflicts.length,0);
  assert.deepEqual(report.diagnostics.orphanClaims,[]);
  assert.deepEqual(report.diagnostics.warnings,[]);
  assert.equal(report.automaticEligible,true);
});

test('real Kristina source externalizes dated mastery while preserving runtime lesson evidence',{skip:!fs.existsSync(path.join(ROOT,'students','kristina')) && 'Retired cabinet snapshot'},()=>{
  const x=fixture('kristina_reconciled_fixture');
  for(const name of ['competency-map-data.js','mastery-authority.js','index.html']){
    write(
      path.join(x.site,name),
      fs.readFileSync(path.join(ROOT,'students','kristina','site',name),'utf8')
    );
  }

  const index=fs.readFileSync(
    path.join(ROOT,'students','kristina','site','index.html'),
    'utf8'
  );
  assert.ok(index.indexOf('competency-map-data.js')<index.indexOf('mastery-authority.js'));
  assert.ok(index.indexOf('mastery-authority.js')<index.indexOf('competency-map.js'));
  assert.equal(/item\\.level\\s*=/.test(index),false);

  const report=inspectLegacyLearningState(x);
  const levelCounts=report.mastery.resolved.reduce((counts,item)=>{
    counts[item.level]=(counts[item.level]||0)+1;
    return counts;
  },{});

  assert.equal(report.catalog?.count,360);
  assert.equal(report.mastery.resolved.length,360);
  assert.deepEqual(levelCounts,{0:340,2:17,3:3});
  assert.ok(report.mastery.resolved.every(item=>
    item.sourceKind==='mastery-authority'&&
    item.sourcePath==='site/mastery-authority.js'
  ));
  assert.equal(report.mastery.conflicts.length,0);
  assert.deepEqual(report.diagnostics.orphanClaims,[]);
  assert.deepEqual(report.diagnostics.warnings,[]);
  assert.equal(report.automaticEligible,true);

  const sandbox=createLegacySandbox();
  executeLegacyFile({
    sandbox,
    filePath:path.join(x.site,'competency-map-data.js'),
    relativePath:'site/competency-map-data.js'
  });
  executeLegacyFile({
    sandbox,
    filePath:path.join(x.site,'mastery-authority.js'),
    relativePath:'site/mastery-authority.js'
  });
  const data=sandbox.window.COMPETENCY_MAP_DATA;
  const byId=new Map(data.groups.flatMap(group=>group.items).map(item=>[item.id,item]));

  assert.equal(data.meta.updated,'22.09.2026');
  assert.equal(byId.get('ege03_01').level,2);
  assert.equal(byId.get('ege03_01').material.href,'../pdf_docs/14.09.26.pdf');

  assert.equal(byId.get('ege08_17').level,3);
  assert.equal(byId.get('ege08_17').repeat,false);
  assert.equal(byId.get('ege08_17').material.href,'15.09.26.html');
  assert.ok(byId.get('ege08_17').evidence.some(entry=>
    entry.text.includes('15.09.26')
  ));

  assert.equal(byId.get('ege08_18').level,2);
  assert.equal(byId.get('ege08_18').repeat,true);
  assert.equal(byId.get('ege08_18').material.href,'15.09.26.html');
  assert.ok(byId.get('ege08_18').evidence.some(entry=>
    entry.text.includes('15.09.26')
  ));

  assert.equal(byId.get('ege07_13').level,2);
  assert.equal(byId.get('ege07_13').repeat,true);
  assert.equal(byId.get('ege07_13').material.href,'22.09.26.html');
  assert.ok(byId.get('ege07_13').evidence.some(entry=>
    entry.text.includes('22.09.26')
  ));
});

test('real Nastya Pavlova source reconciles ID overlays before root EGE-2027 runtime transform',()=>{
  const x=fixture('nastya_pavlova_reconciled_fixture');
  const studentRoot=path.join(x.root,'students',x.studentId);

  for(const name of ['competency-map-data.js','mastery-authority.js','competency-map.js']){
    write(
      path.join(studentRoot,name),
      fs.readFileSync(path.join(ROOT,'students','nastya_pavlova',name),'utf8')
    );
  }
  for(const name of ['index.html','stage04-mastery.js']){
    write(
      path.join(x.site,name),
      fs.readFileSync(path.join(ROOT,'students','nastya_pavlova','site',name),'utf8')
    );
  }

  const index=fs.readFileSync(
    path.join(ROOT,'students','nastya_pavlova','site','index.html'),
    'utf8'
  );
  assert.ok(index.indexOf('../competency-map-data.js')<index.indexOf('../mastery-authority.js'));
  assert.ok(index.indexOf('../mastery-authority.js')<index.indexOf('../competency-map.js'));
  assert.equal(/item\\.level\\s*=/.test(index),false);

  const report=inspectLegacyLearningState(x);
  const ids=new Set(report.catalog?.ids||[]);
  const levelCounts=report.mastery.resolved.reduce((counts,item)=>{
    counts[item.level]=(counts[item.level]||0)+1;
    return counts;
  },{});

  assert.equal(report.catalog?.count,379);
  assert.equal(report.mastery.resolved.length,367);
  assert.deepEqual(levelCounts,{0:310,2:57});
  assert.ok(report.mastery.resolved.every(item=>
    item.sourceKind==='mastery-authority'&&
    item.sourcePath==='mastery-authority.js'
  ));
  for(const id of [
    'ege2027_t6_random_variable',
    'ege2027_t6_variance',
    'ege2027_t6_stddev',
    'ege2027_t17_variables',
    'ege2027_t17_optimization',
    'ege2027_t17_interpretation'
  ])assert.equal(ids.has(id),true,id);
  assert.ok(report.diagnostics.catalogTransforms.some(item=>
    item.transform==='ege-profile-2027'&&
    item.runtimeSourcePath==='competency-map.js'
  ));
  assert.equal(report.mastery.conflicts.length,0);
  assert.deepEqual(report.diagnostics.orphanClaims,[]);
  assert.deepEqual(report.diagnostics.warnings,[]);
  assert.equal(report.automaticEligible,true);

  const sandbox=createLegacySandbox();
  executeLegacyFile({
    sandbox,
    filePath:path.join(studentRoot,'competency-map-data.js'),
    relativePath:'competency-map-data.js'
  });
  executeLegacyFile({
    sandbox,
    filePath:path.join(studentRoot,'mastery-authority.js'),
    relativePath:'mastery-authority.js'
  });
  const data=sandbox.window.COMPETENCY_MAP_DATA;
  const byId=new Map(data.groups.flatMap(group=>group.items).map(item=>[item.id,item]));

  assert.equal(Object.keys(sandbox.window.STUDENT_MASTERY_AUTHORITY.levels).length,367);
  assert.equal(data.lesson.date,'05.10.26');
  assert.equal(data.lesson.title,'Задачи на производительность');
  assert.equal(data.lesson.pdf,'site/05.10.26.html');
  assert.equal(data.lesson.tex,'tex_docs/05.10.26.tex');

  assert.equal(byId.get('calc_01').level,2);
  assert.equal(byId.get('calc_01').evidence.href,'pdf_docs/26.08.26.pdf');

  assert.equal(byId.get('eq_09').level,2);
  assert.equal(byId.get('eq_09').status,'covered');
  assert.equal(byId.get('eq_09').evidence.href,'14.09.26.html');

  assert.equal(byId.get('func_01').level,2);
  assert.equal(byId.get('func_01').evidence.href,'17.09.26.html');

  assert.equal(byId.get('vec_01').level,2);
  assert.equal(byId.get('vec_01').evidence.href,'21.09.26.html');

  assert.equal(byId.get('text_01').level,2);
  assert.equal(byId.get('text_01').evidence.href,'24.09.26.html');

  assert.equal(byId.get('text_05').level,2);
  assert.equal(byId.get('text_05').evidence.href,'28.09.26.html');
  assert.equal(byId.get('text_20').evidence.href,'05.10.26.html');
});

test('real Matvey Gorbachev source resolves title overlays uniquely and fails closed on title drift',()=>{
  const x=fixture('matvey_gorbachev_reconciled_fixture');
  for(const name of ['competency-map-data.js','mastery-authority.js','index.html']){
    write(
      path.join(x.site,name),
      fs.readFileSync(path.join(ROOT,'students','matvey_gorbachev','site',name),'utf8')
    );
  }

  const index=fs.readFileSync(
    path.join(ROOT,'students','matvey_gorbachev','site','index.html'),
    'utf8'
  );
  assert.ok(index.indexOf('competency-map-data.js')<index.indexOf('mastery-authority.js'));
  assert.ok(index.indexOf('mastery-authority.js')<index.indexOf('competency-map.js'));
  assert.equal(/item\\.level\\s*=/.test(index),false);

  const report=inspectLegacyLearningState(x);
  const levelCounts=report.mastery.resolved.reduce((counts,item)=>{
    counts[item.level]=(counts[item.level]||0)+1;
    return counts;
  },{});

  assert.equal(report.catalog?.count,342);
  assert.equal(report.mastery.resolved.length,342);
  assert.deepEqual(levelCounts,{0:275,2:67});
  assert.ok(report.mastery.resolved.every(item=>
    item.sourceKind==='mastery-authority'&&
    item.sourcePath==='site/mastery-authority.js'
  ));
  assert.equal(report.mastery.conflicts.length,0);
  assert.deepEqual(report.diagnostics.orphanClaims,[]);
  assert.deepEqual(report.diagnostics.warnings,[]);
  assert.equal(report.automaticEligible,true);

  const sandbox=createLegacySandbox();
  executeLegacyFile({
    sandbox,
    filePath:path.join(x.site,'competency-map-data.js'),
    relativePath:'site/competency-map-data.js'
  });
  executeLegacyFile({
    sandbox,
    filePath:path.join(x.site,'mastery-authority.js'),
    relativePath:'site/mastery-authority.js'
  });
  const data=sandbox.window.COMPETENCY_MAP_DATA;
  const byId=new Map(data.groups.flatMap(group=>group.items).map(item=>[item.id,item]));

  assert.equal(sandbox.window.STUDENT_MASTERY_AUTHORITY.titleMappingCount,55);
  assert.equal(Object.keys(sandbox.window.STUDENT_MASTERY_AUTHORITY.levels).length,342);
  assert.equal(data.updated,'22.10.2026');
  assert.equal(data.storagePrefix,'matvey_gorbachev-ege-profile-math');
  assert.equal(data.nextAfterBaseline,'functions_09');

  assert.equal(byId.get('powers_01').level,2);
  assert.ok(byId.get('powers_01').evidence.some(entry=>entry.date==='17.09.26'));

  assert.equal(byId.get('functions_13').level,2);
  assert.ok(byId.get('functions_13').evidence.some(entry=>entry.date==='20.09.26'));

  assert.equal(byId.get('vectors_06').level,2);
  assert.ok(byId.get('vectors_06').evidence.some(entry=>entry.date==='24.09.26'));

  assert.equal(byId.get('equations_07').level,2);
  assert.ok(byId.get('equations_07').evidence.some(entry=>
    entry.date==='27.09.26'&&entry.href==='27.09.26.html#roots'
  ));
  assert.equal(byId.get('numbers_06').level,0);
  assert.ok(byId.get('numbers_06').evidence.some(entry=>
    entry.date==='27.09.26'&&entry.href==='27.09.26.html#models'
  ));

  const driftSandbox=createLegacySandbox();
  executeLegacyFile({
    sandbox:driftSandbox,
    filePath:path.join(x.site,'competency-map-data.js'),
    relativePath:'site/competency-map-data.js'
  });
  const driftItems=driftSandbox.window.COMPETENCY_MAP_DATA.groups.flatMap(group=>group.items);
  const duplicateTarget=driftItems.find(item=>item.id==='numbers_01');
  duplicateTarget.title='Показательная функция';
  assert.throws(
    ()=>executeLegacyFile({
      sandbox:driftSandbox,
      filePath:path.join(x.site,'mastery-authority.js'),
      relativePath:'site/mastery-authority.js'
    }),
    /Matvey mastery title mapping changed/
  );
});

test('real Darya Savenkova linked lesson progress becomes repository mastery without changing the dashboard source',{skip:!fs.existsSync(path.join(ROOT,'students','darya_savenkova')) && 'Retired cabinet snapshot'},()=>{
  const x=fixture('darya_savenkova_linked_progress_fixture');
  for(const name of ['competency-map-data.js','lesson-14.09.26-progress.js','index.html']){
    write(
      path.join(x.site,name),
      fs.readFileSync(path.join(ROOT,'students','darya_savenkova','site',name),'utf8')
    );
  }

  const report=inspectLegacyLearningState(x);
  const levelCounts=report.mastery.resolved.reduce((counts,item)=>{
    counts[item.level]=(counts[item.level]||0)+1;
    return counts;
  },{});

  assert.equal(report.catalog?.count,356);
  assert.equal(report.mastery.resolved.length,7);
  assert.deepEqual(levelCounts,{2:5,3:2});
  assert.ok(report.mastery.resolved.every(item=>
    item.sourceKind==='linked-progress-overlay'&&
    item.sourcePath==='site/lesson-14.09.26-progress.js'&&
    item.resolution===undefined
  ));
  assert.ok(report.sources.some(item=>
    item.path==='site/lesson-14.09.26-progress.js'&&
    item.kind==='linked-progress-overlay'
  ));
  assert.equal(report.mastery.conflicts.length,0);
  assert.deepEqual(report.diagnostics.orphanClaims,[]);
  assert.deepEqual(report.diagnostics.warnings,[]);
  assert.equal(report.automaticEligible,true);

  const sandbox=createLegacySandbox();
  executeLegacyFile({
    sandbox,
    filePath:path.join(x.site,'competency-map-data.js'),
    relativePath:'site/competency-map-data.js'
  });
  executeLegacyFile({
    sandbox,
    filePath:path.join(x.site,'lesson-14.09.26-progress.js'),
    relativePath:'site/lesson-14.09.26-progress.js'
  });
  const data=sandbox.window.COMPETENCY_MAP_DATA;
  const byId=new Map(data.groups.flatMap(group=>group.items).map(item=>[item.id,item]));

  assert.equal(data.meta.updated,'14.09.2026');
  assert.ok(data.meta.sourceNote.includes('подтверждённые результаты пробного занятия'));

  assert.equal(byId.get('ege08_02').level,3);
  assert.equal(byId.get('ege08_02').material.href,'14.09.26.html');

  assert.equal(byId.get('ege08_03').level,2);
  assert.equal(byId.get('ege08_03').repeat,true);
  assert.equal(byId.get('ege08_03').material.href,'14.09.26.html');

  assert.equal(byId.get('ege08_04').level,3);
  assert.equal(byId.get('ege08_06').level,2);
  assert.equal(byId.get('ege08_06').repeat,true);
  assert.equal(byId.get('ege20_02').level,2);
  assert.equal(byId.get('ege20_03').level,2);
});

test('real Mark index stays eligible under the inline mastery guard',()=>{
  const x=fixture('mark_inline_guard_fixture');
  for(const name of ['competency-map-data.js','index.html']){
    write(
      path.join(x.site,name),
      fs.readFileSync(path.join(ROOT,'students','mark_gukin','site',name),'utf8')
    );
  }
  const report=inspectLegacyLearningState(x);
  assert.equal(report.catalog?.count,356);
  assert.equal(
    report.diagnostics.warnings.some(item=>item.type==='inline-mastery-mutation-unresolved'),
    false
  );
  assert.equal(report.automaticEligible,true);
});

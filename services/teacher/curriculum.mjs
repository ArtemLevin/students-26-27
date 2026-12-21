import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {programs} from './programs.mjs';
import {loadCompetencyCatalog} from '../../pipeline/student/publication-contract.mjs';
import {validateStudentContractData,validateKtpPlanData,resolveStudentContractPath} from '../../pipeline/student/contract.mjs';

export const profilePath='site/data/student-profile.json';
const catalogPath='site/data/individual-catalog.json';
const planPath='site/data/ktp-plan.json';
const files=['student-contract.json',profilePath,catalogPath,planPath];
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const normalize=s=>s.trim().replace(/\s+/gu,' ').toLowerCase().replaceAll('ё','е');
const check=(condition,message)=>{if(!condition)throw Error(message);};
const subjects=['math','physics','chemistry'];
export function subjectOf(id){
  return ['filipp_luzianin','kiril_zinoviev_physics','volodia_khachaturian','sofya_luzianina'].includes(id)?'physics':'math';
}
export function snapshot(root,id){
  const file=rel=>resolveStudentContractPath(root,id,rel);
  const contract=validateStudentContractData(read(file('student-contract.json')),{studentId:id});
  const profile=fs.existsSync(file(profilePath))?read(file(profilePath)):null;
  const groups=JSON.parse(JSON.stringify(loadCompetencyCatalog(file(contract.competencies.catalog)).data.groups));
  const plan=validateKtpPlanData(read(file(contract.planning.plan)),{studentId:id});
  const subject=profile?.subject??subjectOf(id);
  check(subjects.includes(subject),'Не удалось определить предмет.');
  return {contract,profile,groups,plan,subject,revision:hash([contract,profile,groups,plan])};
}
// Legacy catalogs have overlapping IDs (e.g. energy_01) with unrelated meanings.
// Present the same collision-free IDs to both the browser and the server validator.
export function choices(previous){
  if(!previous)return programs;
  const old=previous.groups.flatMap(g=>g.items);
  const known=new Map(old.map(item=>[item.id,item]));
  const mapped=new Map(old.filter(i=>i.templateId).map(i=>[i.templateId,i]));
  return programs.filter(p=>p.subject===previous.subject).map(p=>({...p,groups:p.groups.map(g=>({
    ...g,items:g.items.map(item=>{
      const prior=mapped.get(item.id);
      if(prior&&normalize(prior.title)===normalize(item.title))return prior;
      const match=known.get(item.id);
      if(!match||normalize(match.title)===normalize(item.title))return item;
      const id='course_'+hash([p.key,item.id,normalize(item.title)]).slice(0,20);
      return {...item,id};
    })
  }))}));
}
export function selection(data,previous){
  const {key,grade,sections,skills,custom=[],links=[]}=data;
  const current=key==='current'&&previous;
  if(current&&!previous.profile){
    const gradeInProgram=previous.contract.program.match(/(\d+) класс/);
    if(gradeInProgram)check(grade===Number(gradeInProgram[1]),'Для смены класса выберите новую программу.');
  }
  if(current)check(!links.length,'Для сопоставления выберите новую программу.');
  const template=current?{subject:previous.subject,groups:previous.groups.filter(g=>!g.history),
    program:previous.contract.program,grade:previous.profile?.grade}:choices(previous).find(p=>p.key===key);
  check(template&&(!previous||template.subject===previous.subject)&&Number.isInteger(grade)&&grade>=5&&grade<=11&&
    (!template.grade||grade===template.grade),'Проверьте класс и программу.');
  const program=current?template.program:template.program+(template.grade?'':' · '+grade+' класс');
  check(Array.isArray(sections)&&new Set(sections).size===sections.length,'Проверьте разделы.');
  let groups=template.groups.filter(g=>sections.includes(g.id));
  check(groups.length===sections.length,'Проверьте состав разделов.');
  const selected=new Set(skills??groups.flatMap(g=>g.items.map(i=>i.id)));
  check(skills===undefined||Array.isArray(skills)&&skills.length===selected.size,'Проверьте выбранные навыки.');
  check(Array.isArray(custom)&&custom.length<=60&&Array.isArray(links)&&links.length<=500,'Проверьте дополнительные навыки и связи.');
  const old=new Map(previous?.groups.flatMap(g=>g.items.map(i=>[i.id,i]))||[]);
  const aliases=new Map();
  for(const {from,to} of links){
    check(old.has(from)&&selected.has(to)&&!aliases.has(to)&&!old.has(to),'Связь с прежним навыком недоступна.');
    aliases.set(to,from);
  }
  const names=new Set(),used=new Set();
  groups=groups.map(g=>({...g,items:g.items.filter(i=>selected.has(i.id)).map(item=>{
    const id=aliases.get(item.id)??item.id;
    check(!used.has(id),'Один прежний навык связан с несколькими новыми. Проверьте выбор.');
    used.add(id);
    names.add(normalize(item.title));
    return id===item.id?item:{...item,id,templateId:item.id};
  })}));
  check(used.size===selected.size&&groups.every(g=>g.items.length),'Выберите навыки в каждом отмеченном разделе.');
  if(custom.length){
    const items=custom.map(title=>{
      check(typeof title==='string'&&title.trim()&&title.length<=150&&!/[<>\u0000-\u001f\u007f]/u.test(title),'Проверьте текст своего навыка.');
      const label=normalize(title);
      check(!names.has(label),'Такой навык уже выбран.');
      names.add(label);
      const id='personal_'+hash([template.subject,label]).slice(0,20);
      check(!used.has(id),'Повтор собственного навыка.');
      used.add(id);
      return {id,title:title.trim()};
    });
    let group=groups.find(g=>g.id==='personal');
    if(!group){group={id:'personal',name:'Индивидуальные навыки',short:'Свои',items:[]};groups.push(group);}
    group.items.push(...items);
  }
  check(groups.length,'Выберите хотя бы один навык.');
  return {program,template,groups,used};
}
export function planRows(groups,program,start=0){
  return groups.map(({name,items},i)=>({
    id:'ktp-'+String(start+i+1).padStart(3,'0'),order:start+i+1,plannedDate:null,stageId:'course',stage:program,
    block:name,topic:name,content:items.slice(0,5).map(x=>x.title).join('. '),
    result:'Самостоятельно решить задачу по теме «'+name+'».',check:'Объяснить решение и проверить результат.',
    homework:'Закрепить разобранные приёмы на заданиях урока.',targetCompetencies:items.map(x=>x.id)
  }));
}

// A single atomic pointer selects a complete, private set of JSON documents.
export function draft(local,id){
  const pointer=path.join(local,'changes',id+'.json');
  if(!fs.existsSync(pointer))return;
  const {version,base}=read(pointer);
  check(/^[0-9a-f-]{36}$/.test(version),'Повреждён черновик программы.');
  return {root:path.join(local,'versions',version),base,version};
}
export function edit(local,baseRoot,visibleRoot,data){
  const {id,grade,key}=data;
  const original=snapshot(baseRoot,id);
  check(!data.owner,'Нельзя сменить владельца кабинета.');
  if(visibleRoot!==baseRoot)check(draft(local,id).base===original.revision,
    'Исходная программа изменилась. Отмените устаревший черновик перед правкой.');
  const previous=visibleRoot===baseRoot?original:snapshot(visibleRoot,id);
  check(previous.revision===data.revision,'Программа изменилась. Откройте редактор повторно.');
  const {program,groups,used}=selection(data,previous);
  const {contract,plan,subject}=original;
  check(contract.planning.plan===planPath,'Требуется индивидуальная проверка пути КТП.');
  const current=key==='current';
  const version=randomUUID();
  const profile={id,name:contract.studentName,grade,subject,program,version,
    key:current?previous.profile?.key??'current':key,
    sections:groups.map(g=>g.id),...(previous.profile?.owner?{owner:previous.profile.owner}:{})};
  // Keep the original plan intact for every historical ktpRef and state record.
  const published=baseRoot!==local;
  if(!published)plan.lessons=[];
  const oldIds=new Set(plan.lessons.flatMap(l=>l.targetCompetencies));
  const additions=groups.map(g=>({...g,items:g.items.filter(i=>!oldIds.has(i.id))})).filter(g=>g.items.length);
  plan.lessons.push(...planRows(additions,program,plan.lessons.at(-1)?.order??0));
  validateKtpPlanData(plan,{studentId:id});
  if(published){
    const history=original.groups.flatMap(g=>g.items).filter(i=>!used.has(i.id));
    if(history.length)groups.push({id:'past_skills',history:true,name:'История · прежняя программа',short:'История',items:history});
  }
  groups.forEach((g,i)=>g.code=String(i+1).padStart(2,'0'));
  contract.program=program;
  contract.competencies.catalog=catalogPath;
  const target=path.join(local,'versions',version),dir=path.join(target,'students',id);
  fs.mkdirSync(path.join(dir,'site/data'),{recursive:true});
  for(const [i,value] of [contract,profile,{studentId:id,groups},plan].entries())
    fs.writeFileSync(path.join(dir,files[i]),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
  snapshot(target,id);
  const pointer=path.join(local,'changes',id+'.json');
  fs.mkdirSync(path.dirname(pointer),{recursive:true});
  fs.writeFileSync(pointer+version,JSON.stringify({version,base:original.revision}),{flag:'wx'});
  fs.renameSync(pointer+version,pointer);
}

// Compare to the exact Git checkout. Never apply an edit over a changed curriculum.
export function applyDraft(local,work,id){
  const change=draft(local,id);
  if(!change)return [];
  const original=snapshot(work,id);
  if(original.profile?.version===change.version)return [];
  check(original.revision===change.base,'Программа в GitHub изменилась. Обновите копию и повторите выбор.');
  const updated=snapshot(change.root,id);
  check(updated.profile.version===change.version&&updated.subject===original.subject,'Проверьте версию программы.');
  return files.map(file=>{
    const relative='students/'+id+'/'+file;
    fs.copyFileSync(path.join(change.root,relative),path.join(work,relative));
    return relative;
  });
}

import {selection,planRows,profilePath,draft,edit} from './curriculum.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {programs} from './programs.mjs';
import {chooseFingerprint,renderStudentContract,renderIndex,renderLessonRegistry} from '../../scripts/create-student.mjs';

export const validId=id=>typeof id==='string' && /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(id)
  && id.length<=64 && !/^(con|prn|aux|nul|com\d|lpt\d)$/.test(id);
const json=value=>JSON.stringify(value,null,2)+'\n';
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));

const roots=new Map();
export function privateRoot(root){
  if(!roots.has(root)){
    const dir=execFileSync('git',['rev-parse','--absolute-git-dir'],{cwd:root,encoding:'utf8'}).trim();
    roots.set(root,path.join(dir,'teacher-roster'));
  }
  return roots.get(root);
}
export function profile(root,id){
  if(!validId(id))return;
  const file=path.join(root,'students',id,profilePath);
  if(!fs.existsSync(file)||fs.realpathSync(file)!==file)return;
  const data=read(file);
  if(data.id===id&&(!data.owner||validId(data.owner))&&
      (data.key==='current'||programs.some(p=>p.key===data.key&&p.subject===data.subject)))return data;
}
export function cabinetRoot(root,id){
  const base=baseRoot(root,id);
  if(!validId(id))return base;
  const change=draft(privateRoot(root),id);
  if(change&&profile(base,id)?.version!==change.version)return change.root;
  return base;
}
export function baseRoot(root,id){
  if(!validId(id)||fs.existsSync(path.join(root,'students',id)))return root;
  return privateRoot(root);
}
function folders(root){
  const dir=path.join(root,'students');
  return fs.existsSync(dir)?fs.readdirSync(dir,{withFileTypes:true}).filter(x=>x.isDirectory()&&validId(x.name)).map(x=>x.name):[];
}
export function roster(root,html){
  const local=privateRoot(root);
  const known=new Map([...html.matchAll(/data-card data-name="([^"]+)" data-slug="([^"]+)"/g)].map(m=>[m[2],m[1]]));
  const added=[],archive=[];
  for(const id of new Set([...folders(root),...folders(local)])){
    const p=profile(cabinetRoot(root,id),id);
    if(p&&!known.has(id)&&!html.includes('../students/'+id+'/site/index.html')){
      added.push(p);
      if(!p.owner)known.set(id,p.name);
    }
  }
  for(const p of added)if(p.owner&&!known.has(p.owner))known.set(p.id,p.name);
  for(const [id,name] of known)if(fs.existsSync(path.join(local,'archive',id)))archive.push({id,name});
  return {added,archive,known};
}
export function renderHome(config,groups){
  const {name,program}=config;
  return renderIndex(config).replace(/    <section class="la-hero"[\s\S]*?  <\/main>/,
    '    <h1>'+name+'</h1><p>'+program+'</p><section id="map"><h2>Разделы программы</h2><ul>'+
    groups.map(g=>'<li>'+g.name.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</li>').join('')+'</ul></section></main>')
    .replace('<a class="la-theme-toggle" href="ktp.html">КТП</a>','')
    .replace('data-atlas-learning-coverage','data-atlas-learning-coverage data-heatmap-version="2" data-legacy-map="#map"');
}
export function updateRoster(root,html,data){
  const {action,id,key,grade,sections,owner}=data;
  let {name}=data;
  if(!validId(id))throw Error('Проверьте код ученика. Используйте латиницу, цифры и одиночные подчёркивания.');
  const local=privateRoot(root);
  const {known}=roster(root,html);
  if(action==='archive'||action==='restore'){
    if(!known.has(id))throw Error('Ученик не найден.');
    const dir=path.join(local,'archive');
    fs.mkdirSync(dir,{recursive:true});
    const marker=path.join(dir,id);
    if(action==='archive')fs.writeFileSync(marker,'',{flag:'wx'});
    else fs.unlinkSync(marker);
    return;
  }
  if(action==='edit'||action==='discard'){
    if(!profile(cabinetRoot(root,id),id)&&!html.includes('../students/'+id+'/site/index.html'))throw Error('Кабинет не найден.');
    if(action==='discard'){
      const change=draft(local,id);
      if(!change||change.version!==data.version)throw Error('Обновите список перед отменой.');
      fs.unlinkSync(path.join(local,'changes',id+'.json'));
      return;
    }
    return edit(local,baseRoot(root,id),cabinetRoot(root,id),data);
  }
  if(owner){
    if(!validId(owner)||!known.has(owner))throw Error('Проверьте основную плитку ученика.');
    name=known.get(owner);
  }
  if(action!=='add'||typeof name!=='string'||name.length>90||!/^\p{L}+(?:[ ’'-]\p{L}+)*$/u.test(name))
    throw Error('Проверьте имя и фамилию.');
  if(known.has(id)||[root,local].some(r=>fs.existsSync(path.join(r,'students',id))))
    throw Error('Этот код занят. Проверьте архив или выберите другой код.');
  const {template,groups,program}=selection(data);
  if(owner){
    const card=directory(root,html).match(/<article class="tile" data-card[\s\S]*?<\/article>/g)?.find(c=>c.includes('data-slug="'+owner+'"'));
    if(!card||card.match(/data-topics="([^"]+)"/)[1].split(' ').includes(template.subject))
      throw Error('Такой предмет уже есть у ученика или плитка находится в архиве.');
  }
  const existing=[];
  for(const r of [root,local])for(const slug of folders(r)){
    const file=path.join(r,'students',slug,'site/design.json');
    if(fs.existsSync(file))existing.push({data:read(file)});
  }
  const fingerprint=chooseFingerprint(existing);
  const config={slug:id,name,program,grade:grade+' класс',teacher:'Лёвин А. А.',fingerprint,planningMode:'rolling'};
  const contract=JSON.parse(renderStudentContract(config));
  contract.competencies.mastery='site/data/mastery-state.json';
  const base={version:1,studentId:id},updated=new Date().toISOString().slice(0,10);
  const plan={...base,programVersion:template.version};
  const lessons=planRows(groups,program);
  const index=renderHome(config,groups);
  const files={
    'student-contract.json':json(contract),'site/design.json':json(fingerprint),'site/index.html':index,
    [profilePath]:json({id,name,grade,key,subject:template.subject,program,sections,...(owner?{owner}:{})}),
    'site/lesson-registry.js':renderLessonRegistry(),
    'site/competency-map-data.js':'window.COMPETENCY_MAP_DATA='+json({studentId:id,groups}).trim()+';\n',
    'site/data/mastery-state.json':json({...base,updated,levels:{}}),
    'site/data/homework-reviews.json':json({...base,reviews:[]}),
    'site/data/ktp-plan.json':json({...plan,lessons}),'site/data/ktp-state.json':json({...plan,updated,records:{}}),
    'site/data/lessons/.gitkeep':''
  };
  fs.mkdirSync(path.join(local,'students'),{recursive:true});
  const temp=fs.mkdtempSync(path.join(local,'build-'));
  try{
    for(const [file,content] of Object.entries(files)){
      fs.mkdirSync(path.dirname(path.join(temp,file)),{recursive:true});
      fs.writeFileSync(path.join(temp,file),content);
    }
    fs.renameSync(temp,path.join(local,'students',id));
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
}

// Stage a fixed list only. No private roster state or arbitrary local files enter the PR.
export function seed(root,work,id){
  const local=privateRoot(root);
  if(!profile(local,id))throw Error('Кабинет отсутствует в выбранной версии.');
  const files=['student-contract.json','site/design.json','site/index.html',profilePath,
    'site/lesson-registry.js','site/competency-map-data.js','site/data/mastery-state.json',
    'site/data/homework-reviews.json','site/data/ktp-plan.json','site/data/ktp-state.json'];
  return files.map(file=>{
    const relative='students/'+id+'/'+file,from=path.join(local,relative),to=path.join(work,relative);
    if(fs.realpathSync(from)!==from)throw Error('Проверьте файлы кабинета.');
    fs.mkdirSync(path.dirname(to),{recursive:true});
    fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL);
    return relative;
  });
}

export function directory(root,html){
  const {added,archive,known}=roster(root,html);
  const hidden=new Set(archive.map(x=>x.id));
  const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
  const cards=[...html.matchAll(/<article class="tile" data-card[\s\S]*?<\/article>/g)].map(m=>m[0]);
  for(const p of added){
    if(p.owner&&known.has(p.owner))continue;
    const t=programs.find(t=>t.key===p.key)??{program:p.program,label:p.grade+' класс',subject:p.subject};
    const subject=t.program.split(' · ')[0],level=t.label.split(' · ')[0];
    const name=esc(p.name);
    cards.push(`<article class="tile" data-card data-name="${name}" data-slug="${p.id}" data-level="${level}" data-grade="${p.grade} класс" data-topics="${t.subject}" data-topic="${t.subject}" data-managed-subject="${subject}" data-search="${name} ${esc(p.program)} ${p.id}">
    <a class="tile-main" href="../students/${p.id}/site/index.html">
    <span class="tile-top"><span class="tile-number"></span><span class="tile-level">${t.label}</span></span>
    <span class="tile-name">${name}</span><span class="tile-subject">${subject} · ${p.grade} класс</span>
    <span class="tile-go">Открыть кабинет ↗</span></a>
    <button class="pin" type="button" data-pin="${p.id}" aria-pressed="false">☆</button></article>`);
  }
  const labels={math:'Математика',physics:'Физика',chemistry:'Химия'};
  for(let i=0;i<cards.length;i++){
    const id=cards[i].match(/data-slug="([^"]+)"/)[1];
    const main=profile(cabinetRoot(root,id),id);
    if(main){
      const label=programs.find(t=>t.key===main.key)?.label??main.program.match(/[ЕО]ГЭ/)?.[0]??(main.grade+' класс');
      cards[i]=cards[i].replace('data-search="','data-search="'+esc(main.program)+' ').replace(/data-level="[^"]+"/,'data-level="'+label.split(' · ')[0]+'"')
        .replace(/<span class="tile-level">[^<]*<\/span>/,'<span class="tile-level">'+label+'</span>')
        .replace(/<span class="tile-subject">[^<]*<\/span>/,'<span class="tile-subject">'+labels[main.subject]+' · '+main.grade+' класс</span>');
    }
    for(const child of added.filter(p=>p.owner===id)){
      const subject=labels[child.subject];
      cards[i]=cards[i].replace('data-topics="','data-topics="'+child.subject+' ')
        .replace('data-search="','data-search="'+esc(child.program)+' '+child.id+' ')
        .replace('</article>','<div class="tile-extra"><a data-subject="'+subject+'" href="../students/'+child.id+'/site/index.html">'+esc(child.program)+' ↗</a></div></article>');
    }
    const levels=new Set(),pending=[];
    for(const [,slug] of cards[i].matchAll(/students\/([a-z0-9_]+)\/site\/index.html/g)){
      const visible=cabinetRoot(root,slug),spec=profile(visible,slug);
      if(spec&&visible!==baseRoot(root,slug))pending.push(labels[spec.subject]);
      if(!spec)continue;
      levels.add(spec.grade+' класс');
      const exam=spec.program.match(/[ЕО]ГЭ/)?.[0];
      if(exam)levels.add(exam);
    }
    if(pending.length)cards[i]=cards[i].replace('</article>','<div class="tile-extra">Черновик программы · '+pending.join(', ')+'</div></article>');
    cards[i]=cards[i].replace('data-card ','data-card data-levels="'+[...levels].join('|')+'" ');
  }
  const active=cards.filter(card=>!hidden.has(card.match(/data-slug="([^"]+)"/)[1]))
    .map((card,i)=>card.replace(/(<span class="tile-number">)\d*/,(_,start)=>start+String(i+1).padStart(2,'0')));
  const count=active.reduce((n,card)=>n+(card.match(/href="\.\.\/students\//g)||[]).length,0);
  return html.replace(/<article class="tile" data-card[\s\S]*<\/article>/,()=>active.join('\n'))
    .replace('<strong>23</strong>','<strong>'+active.length+'</strong>')
    .replace('<strong>26</strong>','<strong>'+count+'</strong>')
    .replace('<option>10 класс','<option>11 класс</option><option>10 класс')
    .replace('<option>6 класс</option>','<option>6 класс</option><option>5 класс</option>');
}

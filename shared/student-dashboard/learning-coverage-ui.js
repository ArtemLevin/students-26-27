import {cumulativeCoverage,normalizeCoverageCatalog,COVERAGE_LABELS} from './learning-coverage.js';

const marker=document.querySelector('script[data-atlas-learning-coverage]');
const tag='atlas-learning-coverage';
const glyph={historical:'·',touched:'○',practiced:'✓',assessed:'◇'};
const dateText=date=>date.split('-').reverse().join('.');
function el(name,text,attrs={}){
  const node=document.createElement(name);
  if(text!==null&&text!==undefined)node.textContent=text;
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
  return node;
}
async function json(url){
  const response=await fetch(url,{cache:'no-store'});
  if(!response.ok)throw Error('HTTP '+response.status);
  return response.json();
}
function resolveInside(root,relative){
  if(typeof relative!=='string'||!relative||relative.startsWith('/')||relative.split('/').includes('..'))throw Error('Некорректный путь контракта');
  const url=new URL(relative,root);
  if(url.origin!==root.origin||!url.pathname.startsWith(root.pathname))throw Error('Путь вне кабинета');
  return url;
}
function lessonLink(root,entry){
  if(typeof entry.href!=='string'||!entry.href||entry.href.startsWith('/')||entry.href.split('/').includes('..'))return null;
  try{
    const url=new URL(entry.href,new URL('site/',root));
    if(url.origin!==root.origin||!url.pathname.startsWith(new URL('site/',root).pathname)||!url.pathname.endsWith('.html'))return null;
    if(entry.anchor)url.hash=entry.anchor;
    return url.href;
  }catch{return null;}
}
const style=`
:host{display:block;min-width:0;margin:1.75rem 0 2.5rem;color:inherit;font:inherit;--c-none:#a2a7aa;--c-historical:#9c91b4;--c-touched:#d6bd7f;--c-practiced:#6c9b89;--c-assessed:#4c8198}
*{box-sizing:border-box}.frame{border-top:2px solid currentColor;border-bottom:1px solid currentColor;padding:1.2rem 0 1.6rem;min-width:0}.head{display:flex;align-items:baseline;gap:1rem;flex-wrap:wrap}.kicker{font:600 .72rem/1.5 ui-monospace,monospace;letter-spacing:.1em;opacity:.72}.head h2{font:inherit;font-family:Georgia,serif;font-size:clamp(1.55rem,3vw,2.4rem);line-height:1.15;margin:.3rem 0}.summary{font-size:.92rem;margin:.5rem 0;line-height:1.6}.meter{height:8px;display:flex;margin:.75rem 0;background:color-mix(in srgb,currentColor 14%,transparent);overflow:hidden}.meter span{height:100%}.legend{display:flex;gap:.45rem 1rem;flex-wrap:wrap;font-size:.75rem;margin:.75rem 0}.legend span{display:inline-flex;align-items:center;gap:.35rem}.swatch{width:14px;height:14px;display:inline-grid;place-items:center;background:var(--c-none);color:#182323;font-size:10px;font-weight:700}.swatch.historical,.cell.historical{background:var(--c-historical)}.swatch.touched,.cell.touched{background:var(--c-touched)}.swatch.practiced,.cell.practiced{background:var(--c-practiced)}.swatch.assessed,.cell.assessed{background:var(--c-assessed);color:#fff}.swatch.new{background:transparent;color:inherit;outline:2px solid currentColor;outline-offset:-2px}.controls{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:1rem 0}label{font-size:.78rem;display:grid;gap:.2rem;flex:1;min-width:125px}input,select{font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:2px;min-height:44px;padding:.45rem;min-width:0;width:100%}select option{color:#222;background:#fff}.matrix{display:grid;gap:.7rem}.group{display:grid;grid-template-columns:minmax(125px,1fr) 2fr;gap:.55rem;border-bottom:1px solid color-mix(in srgb,currentColor 20%,transparent);padding:.45rem 0}.group h3{font:600 .8rem/1.35 system-ui,sans-serif;margin:0}.group h3 small{display:block;font-weight:400;opacity:.75;margin-top:.2rem}.cells{display:flex;gap:4px;flex-wrap:wrap}.cell{display:grid;place-items:center;width:25px;height:25px;background:var(--c-none);color:#182323;border:1px solid transparent;cursor:pointer;font:700 13px/1 system-ui,sans-serif;padding:0;border-radius:2px}.cell.new{outline:2px solid currentColor;outline-offset:1px}.cell[aria-pressed=true]{box-shadow:0 0 0 2px currentColor;outline:2px solid currentColor;outline-offset:2px}.cell:focus-visible,input:focus-visible,select:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid currentColor;outline-offset:3px}.details{grid-column:1/-1;min-width:0;margin:.15rem 0 .25rem;border-left:3px solid currentColor;padding:.35rem .8rem;font-size:.88rem;line-height:1.55;overflow-wrap:anywhere;background:color-mix(in srgb,currentColor 4%,transparent)}.detail-head{display:flex;align-items:flex-start;justify-content:space-between;gap:.75rem}.detail-head h3{min-width:0;flex:1}.detail-close{flex:none;min-width:44px;min-height:44px;padding:.3rem .6rem;border:1px solid currentColor;border-radius:3px;color:inherit;background:transparent;font:inherit;cursor:pointer}.detail-close:focus-visible{outline:3px solid currentColor;outline-offset:3px}.details p{margin:.35rem 0}.details h3{font-size:1rem;margin:.4rem 0}.details a{color:inherit;text-decoration:underline;text-underline-offset:3px}.details ul{margin:.5rem 0;padding-left:1.2rem}.details li{margin:.25rem 0}.note{font-size:.78rem;opacity:.8;line-height:1.55}.error{border:1px solid currentColor;padding:.8rem}summary{cursor:pointer;font-size:.83rem;font-weight:600;min-height:40px;padding:.5rem 0}[hidden]{display:none!important}@media(max-width:600px){.group{grid-template-columns:1fr}.cell{width:34px;height:34px}.head{gap:.3rem}.frame{padding:1rem 0}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
`;
const radialStyle=`
.radial-coverage{margin:1rem 0 1.4rem;display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);align-items:center;gap:1rem}
.radial-coverage svg{display:block;width:min(100%,560px);height:auto;margin:auto;overflow:visible}
.radial-coverage .radial-sector{stroke:currentColor;stroke-width:.7;stroke-opacity:.55;cursor:pointer;transition:opacity .15s}
.radial-coverage .radial-sector[data-relation="none"]{fill:var(--c-none);fill-opacity:.46}
.radial-coverage .radial-sector[data-relation="historical"]{fill:var(--c-historical)}
.radial-coverage .radial-sector[data-relation="touched"]{fill:var(--c-touched)}
.radial-coverage .radial-sector[data-relation="practiced"]{fill:var(--c-practiced)}
.radial-coverage .radial-sector[data-relation="assessed"]{fill:var(--c-assessed)}
.radial-coverage .radial-sector[data-new="true"]{stroke-width:2;stroke-opacity:1}
.radial-coverage .radial-sector[data-filtered="true"]{opacity:.13;pointer-events:none}
.radial-coverage .radial-sector[data-selected="true"],.radial-coverage .radial-sector:hover{stroke-width:2.5;stroke-opacity:1}
.radial-coverage .radial-center{fill:currentColor;text-anchor:middle;pointer-events:none}
.radial-groups{display:grid;gap:.45rem;list-style:none;padding:0;margin:0;font-size:.82rem}
.radial-groups li{display:grid;grid-template-columns:1.55rem 1fr auto;gap:.4rem;align-items:start}
.radial-groups li span:last-child{font-variant-numeric:tabular-nums;white-space:nowrap;opacity:.85}
@media(max-width:680px){.radial-coverage{grid-template-columns:minmax(0,1fr)}.radial-coverage svg,.radial-groups{min-width:0;max-width:100%}.radial-groups li{grid-template-columns:1.55rem minmax(0,1fr) auto}.radial-groups li span:nth-child(2){overflow-wrap:anywhere}}
@media(prefers-reduced-motion:reduce){.radial-coverage .radial-sector{transition:none}}
@media print{.radial-coverage .radial-sector{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
`;
const SVG_NS='http://www.w3.org/2000/svg';
function svgNode(name,attrs={},text=null){
  const n=document.createElementNS(SVG_NS,name);
  for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
  if(text!==null)n.textContent=text;
  return n;
}
function annularPath(r0,r1,a0,a1){
  const at=(r,a)=>[270+r*Math.cos(a),270+r*Math.sin(a)].map(x=>x.toFixed(3)).join(' ');
  const large=a1-a0>Math.PI?1:0;
  return 'M '+at(r1,a0)+' A '+r1+' '+r1+' 0 '+large+' 1 '+at(r1,a1)+' L '+at(r0,a1)+' A '+r0+' '+r0+' 0 '+large+' 0 '+at(r0,a0)+' Z';
}
function renderRadial(model,catalog,onSelect){
  const section=el('section',null,{class:'radial-coverage','aria-label':'Круговая карта накопленного учебного охвата'});
  const svg=svgNode('svg',{viewBox:'0 0 540 540','aria-hidden':'true','data-coverage-radial':''});
  const legend=el('ol',null,{class:'radial-groups'});
  const groups=catalog.groups.filter(g=>g.items.length);
  const nodes=new Map();
  const rings=4,columns=groups.reduce((n,g)=>n+Math.ceil(g.items.length/rings),0);
  const gap=Math.min(.025,Math.PI/Math.max(1,groups.length*20));
  const usable=Math.PI*2-gap*groups.length;
  let start=-Math.PI/2;
  for(const [i,group] of groups.entries()){
    const cols=Math.ceil(group.items.length/rings),span=columns?usable*cols/columns:0,step=span/cols;
    for(const [j,item] of group.items.entries()){
      const ring=j%rings,col=Math.floor(j/rings),a=start+col*step, inset=Math.min(.008,step*.12);
      const state=model.byId.get(item.id)?.relation||'none',fresh=model.newIds.has(item.id);
      const node=svgNode('path',{d:annularPath(83+ring*43,123+ring*43,a+inset,a+step-inset),class:'radial-sector','data-radial-skill':item.id,'data-relation':state,'data-new':fresh?'true':'false'});
      node.append(svgNode('title',{},item.title+' · '+(COVERAGE_LABELS[state]||'Пока нет отметки')));
      node.addEventListener('click',()=>onSelect(item.id));
      svg.append(node);nodes.set(item.id,node);
    }
    const mid=start+span/2;
    svg.append(svgNode('text',{x:270+253*Math.cos(mid),y:270+253*Math.sin(mid),'text-anchor':'middle','dominant-baseline':'central',fill:'currentColor','font-size':'11'},String(i+1)));
    const row=el('li');row.append(el('span',String(i+1)),el('span',group.name),el('span',group.items.filter(item=>model.byId.has(item.id)).length+' / '+group.items.length));legend.append(row);
    start+=span+gap;
  }
  svg.append(svgNode('text',{x:270,y:264,class:'radial-center','font-size':'32','font-weight':'600'},String(model.byId.size)),svgNode('text',{x:270,y:287,class:'radial-center','font-size':'13'},'из '+catalog.ids.size+' навыков'));
  section.append(svg,legend);return {section,nodes};
}
function locateHost(){
  const main=document.querySelector('main')||document.querySelector('[role="main"]')||document.body;
  const known=[...document.querySelectorAll('#map,#competency-map,#competence-map,#mapSection,#heatmap,#radialMap')].find(n=>main.contains(n));
  const heading=[...main.querySelectorAll('h2,h3')].find(n=>/карт[аы] (?:компетенц|навык|умени|курса)|heatmap/i.test(n.textContent));
  let target=known||heading;
  while(target&&target.parentElement!==main)target=target.parentElement;
  const host=document.createElement(tag);
  if(target&&target.parentElement===main)main.insertBefore(host,target);
  else main.insertBefore(host,main.firstElementChild?.nextElementSibling||null);
  return host;
}
function render(host,model,catalog,root){
  const shadow=host.shadowRoot,frame=el('section',null,{class:'frame','aria-label':'Накопительная карта изучения'});
  const header=el('header',null,{class:'head'});header.append(el('span','LEVIN / ATLAS · ОХВАТ',{class:'kicker'}),el('h2','Накопительная карта изучения'));frame.append(header);
  const total=catalog.ids.size,covered=model.byId.size;
  const latest=model.recent[0]?.date;
  const percentage=total?(100*covered/total).toLocaleString('ru-RU',{maximumFractionDigits:1}):'0';
  const summary=el('p',covered+' из '+total+' компетенций ('+percentage+'%) · '+model.recent.length+' занятий'+(latest?' · '+model.newIds.size+' новых навыков на последнем уроке ('+dateText(latest)+')':''),{class:'summary','data-coverage-summary':'','aria-live':'polite'});
  frame.append(summary);
  const meter=el('div',null,{class:'meter','aria-hidden':'true'});
  for(const key of ['historical','touched','practiced','assessed']){const part=el('span');part.style.width=(total?100*model.counts[key]/total:0)+'%';part.style.background='var(--c-'+key+')';meter.append(part)}frame.append(meter);
  const legend=el('div',null,{class:'legend','aria-label':'Статусы изучения'});
  for(const [key,label] of [['none','Пока нет отметки'],...Object.entries(COVERAGE_LABELS),['new','Впервые на последнем уроке']]){
    const item=el('span'),icon=el('i',glyph[key]||'',{class:'swatch '+key,'aria-hidden':'true'});item.append(icon,document.createTextNode(label));legend.append(item);
  }frame.append(legend);
  frame.append(el('p','Охват обновляется по опубликованным занятиям. Педагогические оценки уровня 0–4 сохраняются в отдельной карте освоения.',{class:'note'}));
  if(model.unlinked)frame.append(el('p',model.unlinked+' записей истории без однозначной связи с каталогом не включены в расчёт.',{class:'note'}));
  const controls=el('div',null,{class:'controls'}),ql=el('label','Поиск навыка'),query=el('input',null,{type:'search',placeholder:'Название компетенции'}),fl=el('label','Показать'),filter=el('select');
  for(const [v,t] of [['all','Все навыки'],['covered','Изучались за курс'],['new','Новое на последнем уроке'],['practiced','Отработано'],['touched','Рассмотрено'],['assessed','Оценивалось'],['historical','Исторические отметки'],['none','Пока нет отметок']])filter.append(el('option',t,{value:v}));
  ql.append(query);fl.append(filter);controls.append(ql,fl);frame.append(controls);
  const radialButtons=new Map();
  // Native cumulative radial implementations retain their own view; legacy cabinets receive a canonical circle here.
  const nativeRadial=Boolean(document.querySelector('[data-map-mode="coverage"]')&&document.querySelector('#radialMap'));
  const radial=nativeRadial?null:renderRadial(model,catalog,id=>{const b=radialButtons.get(id);if(b){b.click();b.focus({preventScroll:true});b.scrollIntoView({block:'center',behavior:'auto'});}});
  if(radial)frame.append(radial.section);
  const found=el('p','',{class:'note','aria-live':'polite','data-coverage-count':''}),matrix=el('div',null,{class:'matrix'});
  frame.append(el('p','Выберите клетку, чтобы увидеть историю изучения и ссылки на материалы под её разделом.',{class:'note'}),found,matrix);
  let selected=null,selectedButton=null,detailPanel=null;
  const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  function discardPanel(){
    if(!detailPanel)return;
    const panel=detailPanel;detailPanel=null;
    panel.getAnimations().forEach(animation=>animation.cancel());
    panel.remove();
  }
  function closeDetails({animate=false,restoreFocus=false}={}){
    const button=selectedButton,panel=detailPanel;
    if(selected!==null)radial?.nodes.get(selected)?.removeAttribute('data-selected');
    selected=null;selectedButton=null;
    if(button){
      button.setAttribute('aria-pressed','false');
      button.setAttribute('aria-expanded','false');
      button.removeAttribute('aria-controls');
      if(restoreFocus)button.focus({preventScroll:true});
    }
    if(!panel)return;
    if(!animate||reducedMotion()||typeof panel.animate!=='function'){discardPanel();return;}
    panel.getAnimations().forEach(animation=>animation.cancel());
    const height=panel.getBoundingClientRect().height;
    panel.inert=true;panel.setAttribute('aria-hidden','true');
    panel.removeAttribute('data-coverage-detail');
    panel.style.overflow='hidden';
    const animation=panel.animate([{height:height+'px',opacity:1},{height:'0px',opacity:0,paddingBlock:'0px',marginBlock:'0px',borderWidth:'0px'}],{duration:150,easing:'ease-in',fill:'forwards'});
    animation.finished.then(()=>{if(detailPanel===panel)discardPanel();},()=>{});
  }
  function select(item,group,row,button,{animate=true}={}){
    if(selected===item.id){closeDetails({animate});return;}
    closeDetails();
    selected=item.id;selectedButton=button;
    radial?.nodes.get(item.id)?.setAttribute('data-selected','true');
    button.setAttribute('aria-pressed','true');
    button.setAttribute('aria-expanded','true');
    button.setAttribute('aria-controls','coverage-detail');
    const evidence=model.byId.get(item.id);
    const details=el('div',null,{class:'details',id:'coverage-detail','role':'region','aria-labelledby':'coverage-detail-title','aria-live':'polite','data-coverage-detail':''});
    const head=el('div',null,{class:'detail-head'});
    const close=el('button','×',{type:'button',class:'detail-close','aria-label':'Закрыть сведения о компетенции',title:'Закрыть'});
    close.addEventListener('click',()=>closeDetails({animate:true,restoreFocus:true}));
    head.append(el('h3',item.title,{id:'coverage-detail-title'}),close);
    details.append(head,el('p',group+' · '+(evidence?COVERAGE_LABELS[evidence.relation]:'Пока нет отметок')));
    if(evidence){const list=el('ul');for(const entry of evidence.entries){
      const li=el('li'),text=dateText(entry.date)+' · '+COVERAGE_LABELS[entry.relation]+' · '+(entry.title||'Занятие'),link=lessonLink(root,entry);
      li.append(link?el('a',text,{href:link}):el('span',text));list.append(li);
    }details.append(list)}
    else details.append(el('p','Связанных занятий пока нет.',{class:'note'}));
    detailPanel=details;row.append(details);
    if(animate&&!reducedMotion()&&typeof details.animate==='function'){
      const height=details.getBoundingClientRect().height;
      details.animate([{height:'0px',opacity:0,paddingBlock:'0px',marginBlock:'0px',overflow:'hidden'},{height:height+'px',opacity:1,overflow:'hidden'}],{duration:180,easing:'ease-out'});
    }
  }
  matrix.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&selected!==null){event.preventDefault();event.stopPropagation();closeDetails({animate:true,restoreFocus:true});}
  });
  function paint(){
    const previous=selected;
    closeDetails();matrix.replaceChildren();radialButtons.clear();let visible=0,restore=null;
    const value=filter.value,q=query.value.trim().toLocaleLowerCase('ru');
    for(const group of catalog.groups){
      const items=group.items.filter(item=>{
        const state=model.byId.get(item.id)?.relation||'none';
        return (!q||(item.title+' '+group.name).toLocaleLowerCase('ru').includes(q))&&(value==='all'||(value==='covered'&&state!=='none')||(value==='new'&&model.newIds.has(item.id))||state===value);
      });
      if(!items.length)continue;
      visible+=items.length;
      const row=el('section',null,{class:'group'}),heading=el('h3',group.name),cells=el('div',null,{class:'cells'});
      heading.append(el('small',group.items.filter(i=>model.byId.has(i.id)).length+' / '+group.items.length+' изучались'));
      for(const item of items){
        const state=model.byId.get(item.id)?.relation||'none',fresh=model.newIds.has(item.id);
        const label=item.title+' · '+(COVERAGE_LABELS[state]||'Пока нет отметок')+(fresh?' · новое на последнем уроке':'');
        const b=el('button',glyph[state]||'–',{type:'button',class:'cell '+state+(fresh?' new':''),'data-skill':item.id,'aria-label':label,title:label,'aria-pressed':'false','aria-expanded':'false'});
        b.addEventListener('click',()=>select(item,group.name,row,b));cells.append(b);radialButtons.set(item.id,b);
        if(previous===item.id)restore={item,group:group.name,row,button:b};
      }row.append(heading,cells);matrix.append(row);
    }
    if(radial)for(const [id,node] of radial.nodes)node.setAttribute('data-filtered',radialButtons.has(id)?'false':'true');
    found.textContent=visible+' из '+total+' навыков';
    if(!visible)matrix.append(el('p','Нет навыков по выбранному фильтру.'));
    if(restore)select(restore.item,restore.group,restore.row,restore.button,{animate:false});
  }
  query.addEventListener('input',paint);filter.addEventListener('change',paint);paint();
  shadow.replaceChildren(el('style',style+radialStyle),frame);host.dataset.status='ready';host.dataset.covered=String(covered);host.dataset.total=String(total);host.dataset.newCount=String(model.newIds.size);
}
async function boot(){
  if(!marker||document.querySelector(tag))return;
  const host=locateHost();host.dataset.status='loading';host.attachShadow({mode:'open'});host.shadowRoot.append(el('style',style),el('p','Загрузка накопленной карты…',{role:'status'}));
  try{
    const contractUrl=new URL(marker.dataset.contract,document.baseURI),root=new URL('./',contractUrl);
    if(root.origin!==location.origin)throw Error('Некорректный источник кабинета');
    const contract=await json(contractUrl);
    if(contract.version!==2||!contract.competencies||!contract.lessons)throw Error('Некорректный контракт кабинета');
    const catalogUrl=resolveInside(root,contract.competencies.catalog),registryUrl=resolveInside(root,contract.lessons.registry);
    const home=/\/site\/(index\.html)?$/.test(location.pathname);
    if(home)registryUrl.searchParams.set("atlas",String(Date.now()));
    const registry=await import(registryUrl.href);
    let raw;
    if(catalogUrl.pathname.endsWith('.json'))raw=await json(catalogUrl);
    else {await import(catalogUrl.href);raw=window.COMPETENCY_MAP_DATA;}
    if(raw?.studentId&&raw.studentId!==contract.studentId)throw Error('Несогласованный каталог');
    const catalog=normalizeCoverageCatalog(raw);
    if(!Array.isArray(registry.LESSONS))throw Error('Некорректный реестр занятий');
    const model=cumulativeCoverage(registry.LESSONS,{knownIds:catalog.ids,includeLegacy:true});
    if(marker.dataset.heatmapVersion==='2'){
      const {readMastery,renderUnifiedHeatmap,mountUnifiedHeatmap}=await import('./heatmap-v2.js');
      const masteryUrl=resolveInside(root,contract.competencies.mastery);
      const mastery=masteryUrl.pathname.endsWith('.json')?await json(masteryUrl):{version:1,studentId:contract.studentId,levels:(await import(masteryUrl.href)).mastery};
      const levels=readMastery(mastery,contract.studentId,catalog.ids);
      renderUnifiedHeatmap(host,model,catalog,root,levels,raw);
      mountUnifiedHeatmap(host,marker);
      if(home)try{
        const {mountHome}=await import('./atlas-home.js');
        await mountHome({contract,rows:registry.LESSONS,root,levels,model,catalog,marker});
      }catch(error){console.warn('Сохранено исходное оформление кабинета',error);}
      host.dataset.status='ready';
    }else render(host,model,catalog,root);
  }catch(error){
    host.dataset.status='error';host.shadowRoot.replaceChildren(el('style',style),el('p','Накопительный охват временно недоступен. Остальные материалы кабинета остаются доступны.',{class:'error',role:'status'}));
    console.error('Atlas learning coverage:',error);
  }
}
void boot();

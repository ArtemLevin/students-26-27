// Heatmap 2.0: one catalog, two independent projections, one active view.
// Read-only. Never derives a mastery level from lesson coverage or writes student data.
import {COVERAGE_LABELS} from './learning-coverage.js';

const NS='http://www.w3.org/2000/svg';
const COVERAGE=[['none','Пока нет отметки','–','#a2a7aa'],['historical',COVERAGE_LABELS.historical,'·','#9c91b4'],['touched',COVERAGE_LABELS.touched,'○','#d6bd7f'],['practiced',COVERAGE_LABELS.practiced,'✓','#6c9b89'],['assessed',COVERAGE_LABELS.assessed,'◇','#4c8198']];
const MASTERY=[['none','Без оценки','–','#a2a7aa'],['0','0 · Не изучено','0','#d3c7b5'],['1','1 · Нужна помощь','1','#d5a28a'],['2','2 · С опорой','2','#d6bd7f'],['3','3 · Уверенно','3','#6c9b89'],['4','4 · Освоено','4','#4c8198']];
const defs=mode=>mode==='coverage'?COVERAGE:MASTERY;
const def=(mode,value)=>defs(mode).find(d=>d[0]===value);
const dateText=date=>date.split('-').reverse().join('.');
function el(tag,text=null,attrs={}){
 const n=document.createElement(tag);if(text!==null)n.textContent=text;
 for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;
}
function svg(tag,attrs={},text=null){
 const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
 if(text!==null)n.textContent=text;return n;
}
function pathRing(r0,r1,a0,a1){
 const at=(r,a)=>[270+r*Math.cos(a),270+r*Math.sin(a)].map(x=>x.toFixed(3)).join(' ');
 const large=a1-a0>Math.PI?1:0;
 return 'M '+at(r1,a0)+' A '+r1+' '+r1+' 0 '+large+' 1 '+at(r1,a1)+' L '+at(r0,a1)+' A '+r0+' '+r0+' 0 '+large+' 0 '+at(r0,a0)+' Z';
}
function linkFor(root,entry){
 if(typeof entry.href!=='string'||!entry.href||entry.href.startsWith('/')||entry.href.split('/').includes('..'))return null;
 const site=new URL('site/',root),url=new URL(entry.href,site);
 if(url.origin!==site.origin||!url.pathname.startsWith(site.pathname)||!url.pathname.endsWith('.html'))return null;
 if(entry.anchor)url.hash=entry.anchor;return url.href;
}
const css=`
:host{display:block;min-width:0;max-width:100%;margin:1rem 0 1.5rem;color:inherit;font:inherit}
*{box-sizing:border-box}[hidden]{display:none!important}
.frame{min-width:0;max-width:100%;border-block:1px solid currentColor;padding:1.15rem 0;overflow-wrap:anywhere}
.kicker{font:600 .72rem/1.5 ui-monospace,monospace;letter-spacing:.11em;opacity:.72}
h2{font:inherit;font-family:Georgia,serif;font-size:clamp(1.7rem,3vw,2.7rem);line-height:1.1;margin:.35rem 0}
h3,p{margin:.4rem 0}.summary{font-size:.92rem;line-height:1.6}.note{font-size:.78rem;line-height:1.5;opacity:.8}
.switches,.controls,.legend{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:.9rem 0}
.switches{justify-content:space-between}.switch{display:flex;flex-wrap:wrap;gap:.2rem;border:1px solid currentColor;padding:.2rem;border-radius:4px;max-width:100%}
button,input,select{font:inherit;color:inherit;background:transparent;min-height:44px;border:1px solid currentColor;border-radius:3px;padding:.45rem .7rem;max-width:100%}
button{cursor:pointer}.switch button{border:0;font-size:.86rem}.switch button[aria-pressed=true]{background:color-mix(in srgb,currentColor 14%,transparent);box-shadow:inset 0 -2px 0 currentColor;font-weight:650}
label{min-width:0;flex:1 1 190px;font-size:.8rem;display:grid;gap:.25rem}input,select{min-width:0;width:100%}select option{color:#222;background:#fff}
.legend{gap:.4rem .8rem;font-size:.76rem}.legend span{display:inline-flex;align-items:center;gap:.35rem}.swatch{display:inline-grid;width:15px;height:15px;place-items:center;background:var(--skill-color);border:1px solid #59605b;color:#172222;font-size:11px;font-weight:700}
.meter{height:7px;display:flex;background:color-mix(in srgb,currentColor 14%,transparent)}.meter span{height:100%}
.radial{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);align-items:center;gap:1rem;margin:1rem 0;min-width:0}
.radial svg{display:block;width:min(100%,560px);height:auto;margin:auto;min-width:0;max-width:100%}
.sector{fill:var(--skill-color);stroke:currentColor;stroke-width:.7;stroke-opacity:.55;cursor:pointer}
.sector[data-state=none]{fill-opacity:.38}.sector[data-new=true]{stroke-width:2;stroke-opacity:1}.sector[data-filtered=true]{opacity:.12;pointer-events:none}
.sector[aria-pressed=true],.sector:focus,.sector:hover{stroke-width:2.6;stroke-opacity:1}.center{fill:currentColor;text-anchor:middle;pointer-events:none}
.groups{display:grid;gap:.45rem;list-style:none;padding:0;margin:0;font-size:.82rem;min-width:0}.groups li{display:grid;grid-template-columns:1.55rem minmax(0,1fr) auto;gap:.4rem}.groups li span:last-child{font-variant-numeric:tabular-nums;white-space:nowrap;opacity:.85}
.matrix{display:grid;gap:.7rem}.group{display:grid;grid-template-columns:minmax(125px,1fr) minmax(0,2fr);gap:.55rem;border-bottom:1px solid color-mix(in srgb,currentColor 20%,transparent);padding:.45rem 0}.group h3{font:600 .8rem/1.35 system-ui,sans-serif;margin:0}.group h3 small{display:block;font-weight:400;opacity:.75;margin-top:.2rem}.cells{display:flex;gap:5px;flex-wrap:wrap;min-width:0}
.cell{display:grid;place-items:center;width:30px;height:30px;min-height:0;padding:0;background:var(--skill-color);color:#182323;border:1px solid transparent;font:700 13px/1 system-ui,sans-serif}.cell[data-new=true]{outline:2px solid currentColor;outline-offset:1px}.cell[aria-pressed=true]{box-shadow:0 0 0 2px currentColor;outline:2px solid currentColor;outline-offset:2px}
button:focus-visible,input:focus-visible,select:focus-visible,a:focus-visible{outline:3px solid currentColor;outline-offset:3px}
.details{grid-column:1/-1;min-width:0;margin:.7rem 0;border-left:3px solid currentColor;padding:.55rem .8rem;font-size:.88rem;line-height:1.55;background:color-mix(in srgb,currentColor 4%,transparent)}
.detail-head{display:flex;align-items:flex-start;justify-content:space-between;gap:.75rem}.detail-head h3{min-width:0;flex:1;font-size:1.05rem}.detail-close{flex:none;min-width:44px}.details a{color:inherit;text-decoration:underline;text-underline-offset:3px}.details ul{padding-left:1.2rem}.details li{margin:.3rem 0}.detail-status{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem}.detail-status p{border:1px solid color-mix(in srgb,currentColor 25%,transparent);padding:.5rem}.detail-status strong{display:block}
@media(max-width:680px){.radial,.group,.detail-status{grid-template-columns:minmax(0,1fr)}.cell{width:34px;height:34px}.switches{justify-content:flex-start}}
@media print{.switches,.controls,.detail-close{display:none!important}.sector,.cell{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
`;
export function readMastery(raw,studentId,knownIds){
 if(!raw||raw.version!==1||raw.studentId!==studentId||!raw.levels||typeof raw.levels!=='object'||Array.isArray(raw.levels))throw Error('Некорректный источник уровней освоения');
 const levels=new Map();
 for(const [id,entry] of Object.entries(raw.levels)){
  if(!knownIds.has(id)||!entry||!Number.isInteger(entry.level)||entry.level<0||entry.level>4)throw Error('Некорректная оценка: '+id);
  levels.set(id,entry);
 }
 return levels;
}
export function renderUnifiedHeatmap(host,model,catalog,root,levels,rawCatalog){
 const shadow=host.shadowRoot,frame=el('section',null,{class:'frame','aria-label':'Единая карта компетенций'});
 frame.append(el('span','LEVIN / ATLAS · HEATMAP 2.0',{class:'kicker'}),el('h2','Карта компетенций'));
 const total=catalog.ids.size,covered=model.byId.size;
 const items=new Map(catalog.groups.flatMap(g=>g.items.map(i=>[i.id,{...i,group:g.name}])));
 const rawItems=new Map(rawCatalog.groups.flatMap(g=>(g.items||[]).map(i=>[i.id,i])));
 let mode='coverage',view='radial',selected=null,focusedId=null,detail=null,activeNodes=new Map();
 const state=id=>mode==='coverage'?(model.byId.get(id)?.relation||'none'):(levels.has(id)?String(levels.get(id).level):'none');
 const fresh=id=>mode==='coverage'&&model.newIds.has(id);
 const status=id=>def(mode,state(id))[1];
 const textFor=id=>items.get(id).title+' · '+status(id)+(fresh(id)?' · впервые на последнем уроке':'');
 const switches=el('div',null,{class:'switches'});
 function switchGroup(label,kind,values){
  const group=el('div',null,{class:'switch',role:'group','aria-label':label});
  const buttons=new Map();
  for(const [id,title] of values){const b=el('button',title,{type:'button',['data-heatmap-'+kind]:id,'aria-pressed':'false'});buttons.set(id,b);group.append(b);}
  switches.append(group);return buttons;
 }
 const modeButtons=switchGroup('Содержание карты','mode',[['coverage','Учебный охват'],['mastery','Освоение']]);
 const viewButtons=switchGroup('Вид карты','view',[['radial','Круговая'],['matrix','Матричная']]);
 frame.append(switches);
 const summary=el('p',null,{class:'summary','data-coverage-summary':'','aria-live':'polite'}),meter=el('div',null,{class:'meter','aria-hidden':'true'}),legend=el('div',null,{class:'legend','aria-label':'Легенда'});
 frame.append(summary,meter,legend);
 frame.append(el('p','Охват определяется опубликованными уроками. Освоение отражает подтверждённые оценки 0–4; отсутствие оценки выделяется отдельно.',{class:'note'}));
 if(model.unlinked)frame.append(el('p',model.unlinked+' исторических записей без однозначной связи с каталогом исключены из охвата.',{class:'note'}));
 const controls=el('div',null,{class:'controls'}),ql=el('label','Поиск навыка'),query=el('input',null,{type:'search',placeholder:'Название, раздел или ID','data-heatmap-search':''}),fl=el('label','Статус'),filter=el('select',null,{'data-heatmap-filter':''});
 ql.append(query);fl.append(filter);controls.append(ql,fl);frame.append(controls);
 const found=el('p',null,{class:'note','aria-live':'polite','data-coverage-count':''}),canvas=el('div',null,{'data-heatmap-canvas':''});
 frame.append(found,canvas);
 function setSummary(){
  const n=mode==='coverage'?covered:levels.size;
  summary.textContent=n+' из '+total+' компетенций '+(mode==='coverage'?'изучались':'имеют подтверждённую оценку')+' ('+(total?(100*n/total).toLocaleString('ru-RU',{maximumFractionDigits:1}):'0')+'%)'+(mode==='coverage'?' · '+model.recent.length+' занятий · '+model.newIds.size+' новых навыков на последнем уроке':'');
  meter.replaceChildren();legend.replaceChildren();
  for(const [key,label,glyph,color] of defs(mode)){
   const count=[...items.keys()].filter(id=>state(id)===key).length;
   if(key!=='none'){const part=el('span');part.style.width=(total?100*count/total:0)+'%';part.style.background=color;meter.append(part);}
   const box=el('span'),sw=el('i',glyph,{class:'swatch','aria-hidden':'true'});sw.style.setProperty('--skill-color',color);box.append(sw,document.createTextNode(label+' · '+count));legend.append(box);
  }
  if(mode==='coverage')legend.append(el('span','Контур · впервые на последнем уроке'));
 }
 function rebuildFilter(){
  filter.replaceChildren(el('option','Все навыки',{value:'all'}),el('option',mode==='coverage'?'Изучались за курс':'Имеют оценку',{value:'covered'}));
  if(mode==='coverage')filter.append(el('option','Новое на последнем уроке',{value:'new'}));
  for(const [value,title] of defs(mode))filter.append(el('option',title,{value}));filter.value='all';
 }
 function allowed(id){
  const i=items.get(id),q=query.value.trim().toLocaleLowerCase('ru'),v=filter.value,s=state(id);
  return (!q||(i.title+' '+i.group+' '+id).toLocaleLowerCase('ru').includes(q))&&(v==='all'||(v==='covered'&&s!=='none')||(v==='new'&&fresh(id))||s===v);
 }
 function mark(node,id){
  const [key,,glyph,color]=def(mode,state(id));node.dataset.state=key;node.dataset.new=String(fresh(id));node.style.setProperty('--skill-color',color);
  node.setAttribute('aria-label',textFor(id));node.setAttribute('aria-pressed',String(selected===id));node.setAttribute('aria-expanded',String(selected===id));if(selected===id)node.setAttribute('aria-controls','heatmap-skill-detail');return glyph;
 }
 function close(restore=true){
  if(detail)detail.remove();detail=null;
  const previous=selected;selected=null;
  if(previous){const n=activeNodes.get(previous);n?.setAttribute('aria-pressed','false');n?.setAttribute('aria-expanded','false');n?.removeAttribute('aria-controls');if(restore)n?.focus({preventScroll:true});}
 }
 function showDetail(id,parent,focus=false){
  if(detail)detail.remove();
  for(const [key,node] of activeNodes){node.setAttribute('aria-pressed',String(key===id));node.setAttribute('aria-expanded',String(key===id));if(key===id)node.setAttribute('aria-controls','heatmap-skill-detail');else node.removeAttribute('aria-controls');}
  selected=id;focusedId=id;
  const i=items.get(id),raw=rawItems.get(id),entry=levels.get(id),evidence=model.byId.get(id);
  detail=el('div',null,{class:'details',id:'heatmap-skill-detail','data-coverage-detail':'',role:'region','aria-label':'Сведения о компетенции',tabindex:'-1'});
  const header=el('div',null,{class:'detail-head'}),button=el('button','×',{type:'button',class:'detail-close','aria-label':'Закрыть сведения о компетенции'});button.addEventListener('click',()=>close());
  header.append(el('h3',i.title),button);detail.append(header,el('p',i.group+' · '+id,{class:'note'}));
  const statuses=el('div',null,{class:'detail-status'}),a=el('p',null,{'data-detail-coverage':''}),b=el('p',null,{'data-detail-mastery':''});
  a.append(el('strong','Учебный охват'),document.createTextNode(evidence?COVERAGE_LABELS[evidence.relation]:'Пока нет отметки'));
  b.append(el('strong','Освоение'),document.createTextNode(entry?def('mastery',String(entry.level))[1]:'Без оценки'));
  statuses.append(a,b);detail.append(statuses);
  if(entry&&typeof entry.basis==='string'&&entry.basis)detail.append(el('p',entry.basis));
  if(typeof raw?.description==='string'&&raw.description)detail.append(el('p',raw.description));
  if(typeof raw?.diagnostic==='string'&&raw.diagnostic)detail.append(el('p','Диагностика: '+raw.diagnostic));
  detail.append(el('h3','История изучения'));
  if(evidence?.entries.length){const list=el('ul');for(const e of evidence.entries){
    const li=el('li'),text=dateText(e.date)+' · '+COVERAGE_LABELS[e.relation]+' · '+(e.title||'Занятие'),link=linkFor(root,e);
    li.append(link?el('a',text,{href:link}):el('span',text));list.append(li);
   }detail.append(list);
  }else detail.append(el('p','Связанных занятий пока нет.',{class:'note'}));
  detail.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}});
  parent.append(detail);if(focus)detail.focus({preventScroll:true});
 }
 function activate(id,parent,focus=false){if(selected===id){close();return;}showDetail(id,parent,focus);}
 function radialView(){
  const wrapper=el('div',null,{class:'radial','data-heatmap-active-view':'radial'}),graph=svg('svg',{viewBox:'0 0 540 540',role:'group','aria-label':'Круговая карта компетенций','data-coverage-radial':''}),groups=el('ol',null,{class:'groups'});
  const detailArea=el('div');
  const list=catalog.groups.filter(g=>g.items.length),rings=4,columns=list.reduce((n,g)=>n+Math.ceil(g.items.length/rings),0),gap=Math.min(.025,Math.PI/Math.max(1,list.length*20)),usable=2*Math.PI-gap*list.length;
  let start=-Math.PI/2;
  for(const [i,g] of list.entries()){
   const cols=Math.ceil(g.items.length/rings),span=columns?usable*cols/columns:0,step=span/cols;
   for(const [j,item] of g.items.entries()){
    const id=item.id,ring=j%rings,col=Math.floor(j/rings),a=start+col*step,inset=Math.min(.008,step*.12),visible=allowed(id);
    const node=svg('path',{d:pathRing(83+43*ring,123+43*ring,a+inset,a+step-inset),class:'sector','data-radial-skill':id,role:'button',tabindex:'-1','data-filtered':String(!visible),'aria-hidden':String(!visible)});
    mark(node,id);node.append(svg('title',{},textFor(id)));
    if(visible){activeNodes.set(id,node);node.addEventListener('click',()=>activate(id,detailArea));node.addEventListener('keydown',e=>{
      const ids=[...activeNodes.keys()],index=ids.indexOf(id);
      if(e.key==='Enter'||e.key===' '){e.preventDefault();activate(id,detailArea,true);return;}
      if(e.key==='Escape'){e.preventDefault();close();return;}
      const delta={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];let next;
      if(delta)next=ids[(index+delta+ids.length)%ids.length];else if(e.key==='Home')next=ids[0];else if(e.key==='End')next=ids.at(-1);
      if(next){e.preventDefault();for(const n of activeNodes.values())n.setAttribute('tabindex','-1');focusedId=next;const n=activeNodes.get(next);n.setAttribute('tabindex','0');n.focus();}
    });}
    graph.append(node);
   }
   const mid=start+span/2;graph.append(svg('text',{x:270+253*Math.cos(mid),y:270+253*Math.sin(mid),'text-anchor':'middle','dominant-baseline':'central',fill:'currentColor','font-size':'11'},String(i+1)));
   const row=el('li');row.append(el('span',String(i+1)),el('span',g.name),el('span',g.items.filter(i=>state(i.id)!=='none').length+' / '+g.items.length));groups.append(row);
   start+=span+gap;
  }
  const first=activeNodes.get(focusedId)||activeNodes.values().next().value;first?.setAttribute('tabindex','0');
  graph.append(svg('text',{x:270,y:264,class:'center','font-size':'32','font-weight':'600'},String(mode==='coverage'?covered:levels.size)),svg('text',{x:270,y:287,class:'center','font-size':'13'},'из '+total+' навыков'));
  wrapper.append(graph,groups);canvas.append(wrapper,detailArea);
  if(selected&&activeNodes.has(selected))showDetail(selected,detailArea);else selected=null;
 }
 function matrixView(){
  const matrix=el('div',null,{class:'matrix','data-heatmap-active-view':'matrix'});canvas.append(matrix);
  let restore=null;
  for(const g of catalog.groups){
   const list=g.items.filter(i=>allowed(i.id));if(!list.length)continue;
   const row=el('section',null,{class:'group'}),heading=el('h3',g.name),cells=el('div',null,{class:'cells'});
   heading.append(el('small',g.items.filter(i=>state(i.id)!=='none').length+' / '+g.items.length));
   for(const i of list){const b=el('button',null,{type:'button',class:'cell','data-skill':i.id,title:textFor(i.id)});b.textContent=mark(b,i.id);activeNodes.set(i.id,b);b.addEventListener('click',()=>activate(i.id,row));b.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}});cells.append(b);if(selected===i.id)restore=row;}
   row.append(heading,cells);matrix.append(row);
  }
  if(selected&&restore)showDetail(selected,restore);else selected=null;
 }
 function paint(){
  canvas.replaceChildren();detail=null;activeNodes=new Map();
  for(const [id,b] of modeButtons)b.setAttribute('aria-pressed',String(mode===id));for(const [id,b] of viewButtons)b.setAttribute('aria-pressed',String(view===id));
  host.dataset.mode=mode;host.dataset.view=view;setSummary();
  if(view==='radial')radialView();else matrixView();
  found.textContent=activeNodes.size+' из '+total+' навыков';if(!activeNodes.size)found.textContent+=' · нет совпадений';
 }
 for(const [id,b] of modeButtons)b.addEventListener('click',()=>{if(mode===id)return;mode=id;rebuildFilter();paint();});
 for(const [id,b] of viewButtons)b.addEventListener('click',()=>{if(view===id)return;view=id;paint();});
 query.addEventListener('input',paint);filter.addEventListener('change',paint);
 rebuildFilter();paint();
 shadow.replaceChildren(el('style',css),frame);host.dataset.covered=String(covered);host.dataset.total=String(total);host.dataset.newCount=String(model.newIds.size);host.dataset.heatmapVersion='2';
}

// Preserve original section ID and its scripts. The old view is restored on demand;
// its elements are concealed only after the new map has rendered successfully.
export function mountUnifiedHeatmap(host,marker){
 const selector=marker.dataset.legacyMap;
 const target=selector&&document.querySelector(selector);
 if(!target||target===host||target.contains(host))throw Error('Не найдена исходная секция карты');
 const extra=marker.dataset.legacyCatalog?document.querySelector(marker.dataset.legacyCatalog):null;
 if(extra&&(extra===target||target.contains(extra)||extra.contains(target)))throw Error('Некорректная дополнительная секция каталога');
 const old=[...target.children,...(extra?[...extra.children]:[])],original=old.map(n=>({n,hidden:n.hidden,inert:n.inert,display:n.style.getPropertyValue('display'),priority:n.style.getPropertyPriority('display')}));
 const labelledby=target.getAttribute('aria-labelledby'),label=target.getAttribute('aria-label');
 const toolbar=el('div',null,{'data-heatmap-switcher':'','style':'display:flex;align-items:center;gap:.7rem;flex-wrap:wrap;margin:.6rem 0'});
 const toggle=el('button','Предыдущая версия карты',{type:'button','data-heatmap-legacy-toggle':'','aria-pressed':'false',style:'font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:3px;padding:.5rem .75rem;min-height:44px;cursor:pointer'});
 toolbar.append(toggle);
 const links=el('span',null,{style:'display:flex;gap:.6rem;flex-wrap:wrap'});
 // Explicitly preserve navigation links from the original map header.
 for(const a of target.querySelectorAll('header a[href]')){
  const href=a.getAttribute('href');
  if(href&&href.startsWith('#')&&href!=='#map'&&document.getElementById(href.slice(1))){const copy=el('a',a.textContent.trim(),{href});links.append(copy);}
 }
 if(links.childElementCount)toolbar.append(links);
 const style=el('style','[data-heatmap-legacy-hidden],[data-heatmap-unified-hidden]{display:none!important}');
 target.prepend(style,toolbar,host);
 const catalogLink=extra?el('a','Открыть матричный вид единой карты',{href:'#map','data-heatmap-catalog-link':''}):null;
 const extraLabel=extra?.getAttribute('aria-labelledby');
 if(catalogLink){extra.prepend(catalogLink);catalogLink.addEventListener('click',()=>{host.shadowRoot.querySelector('[data-heatmap-view="matrix"]')?.click();});}
 function setLegacy(legacy){
  for(const {n,hidden,inert,display,priority} of original){
   n.toggleAttribute('data-heatmap-legacy-hidden',!legacy);
   n.hidden=legacy?hidden:true;n.inert=legacy?inert:true;
   if(legacy){if(display)n.style.setProperty('display',display,priority);else n.style.removeProperty('display');}
   else n.style.setProperty('display','none','important');
  }
  host.toggleAttribute('data-heatmap-unified-hidden',legacy);host.inert=legacy;
  if(legacy){if(labelledby)target.setAttribute('aria-labelledby',labelledby);else target.removeAttribute('aria-labelledby');if(label)target.setAttribute('aria-label',label);else target.removeAttribute('aria-label');}
  else {target.removeAttribute('aria-labelledby');target.setAttribute('aria-label','Карта компетенций');}
  if(extra){catalogLink.hidden=legacy;if(legacy){if(extraLabel)extra.setAttribute('aria-labelledby',extraLabel);extra.removeAttribute('aria-label');}else {extra.removeAttribute('aria-labelledby');extra.setAttribute('aria-label','Переход к каталогу компетенций');}}
  links.hidden=legacy;toggle.setAttribute('aria-pressed',String(legacy));toggle.textContent=legacy?'Вернуться к единой карте':'Предыдущая версия карты';host.dataset.legacyActive=String(legacy);
 }
 toggle.addEventListener('click',()=>setLegacy(toggle.getAttribute('aria-pressed')!=='true'));
 setLegacy(false);
}

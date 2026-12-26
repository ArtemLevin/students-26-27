import {subjectName,shift,selectRows,totals,series} from './aggregate.mjs';
const $=id=>document.getElementById(id);
const esc=value=>String(value).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const pct=x=>x===null?'—':Math.round(x*100)+'%';
const short=d=>d.slice(8)+'.'+d.slice(5,7);
const stamp=d=>new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(d));
const paths={
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  calendar:'M4 5h16q1 0 1 1v14H3V6q0-1 1-1M7 3v4m10-4v4M3 10h18',
  user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21q0-7 8-7t8 7',
  print:'M6 9V3h12v6m-12 8H2V9h20v8h-4M6 14h12v7H6zM17 11h1',
  reload:'M20 6v5h-5M20 11a8 8 0 1 0-1 6',
  arrow:'m9 6 6 6-6 6',up:'M6 18 18 6M7 6h11v11',x:'M5 5l14 14M19 5 5 19',
  check:'M21 12a9 9 0 1 1-4-7M8 11l4 4L22 4',
  quality:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 12 22 2',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
  list:'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 14l3 3 5-6',
  bell:'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20q2 2 4 0',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3q-1 0-1 2M12 17v.1',
  pen:'m4 16 12-12 4 4-12 12-5 1zM14 6l4 4M13 21h8'
};
const icon=(name,size=18)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(n=>n.innerHTML=icon(n.dataset.icon));
const palette=[['#08826a','#e3f5ef'],['#5968cc','#eeeffe'],['#b26a12','#fff2dd'],['#3776a2','#e6f3fd'],['#b95034','#ffede7']];
const tone=i=>'--tone:'+palette[i][0]+';--tint:'+palette[i][1];
const badge=(name,i)=>'<span class="icon" style="'+tone(i)+'">'+icon(name,19)+'</span>';
const metrics=[
  ['completion','Выполнение','check',t=>t.done+' из '+t.n+' выполнено',t=>'Полностью выполненные задания среди обязательных. Начато '+t.tried+' из '+t.n+'. Без сведений — '+t.unknown+'.'],
  ['quality','Качество','quality',t=>t.scored+' из '+t.reviewed+' с баллами',t=>'Набрано '+Number(t.points.toFixed(2))+' из '+t.scored*100+' баллов. Задания без оценки исключены.'],
  ['punctuality','В срок','clock',t=>t.timely+' из '+t.due+' вовремя',t=>'Учитываются задания, срок которых наступил. Время или факт выполнения неизвестны по '+t.uncertain+' заданиям.'],
  ['coverage','Охват проверки','list',t=>t.reviewed+' из '+t.tried+' проверено',t=>'Подтверждённые проверки среди начатых заданий. Черновики в числитель не входят.']
];
const issues=[
  ['pending','Ждут подтверждения','pen',1,'Черновики проверок',r=>r.pending],
  ['debt','Остались незавершёнными','clock',4,'Частично решены или пропущены',r=>r.overdue&&!r.unknown],
  ['unclear','Нет сведений','help',2,'Срок прошёл, результат неизвестен',r=>r.overdue&&r.unknown]
];
const cols=[['name','Ученик'],['subject','Предмет'],['n','Задано'],['completion','Выполнение'],['quality','Качество (n)'],['punctuality','В срок'],['coverage','Проверено'],['debt','Долги']];
let data,rows=[],students=[],buckets=[],order='name',direction=1,visible=[true,true],token=location.hash.slice(1);
if (location.protocol==='http:') history.replaceState(null,'','/');
const offline=globalThis.HAOS_DEMO;
function options(id,all,values) {
  const old=$(id).value;
  $(id).replaceChildren(new Option(all,''),...values.map(([k,v])=>new Option(v,k)));
  if ([...$(id).options].some(o=>o.value===old)) $(id).value=old;
}
async function loadData(){
  $('refresh').disabled=true;
  try {
    let next=offline;
    if (!next) {
      const response=await fetch('/overview',{cache:'no-store',headers:{Authorization:'Bearer '+token}});
      if (!response.ok) throw Error();
      next=await response.json();
    }
    data=next;
    $('mode').textContent=data.demo?'Демоданные':'Локально';
    $('mode').className=data.demo?'':'live';
    $('refresh').hidden=Boolean(offline);
    const list=data.assignments;
    options('subject','Все предметы',[...new Set(list.map(a=>a.subject))].map(s=>[s,subjectName(s)]));
    options('person','Все ученики',[...new Map(list.map(a=>[a.person,a.name]))].sort((a,b)=>a[1].localeCompare(b[1],'ru')));
    if (!$('start').value) $('start').value=shift(data.today,-55);
    if (!$('end').value) $('end').value=data.today;
    $('end').max=data.today;
    $('alert').hidden=true;
    render();
  } catch {
    $('alert').hidden=false;
    $('alert').textContent=data?'Обновить не удалось. На экране осталась предыдущая сводка.':'Данные недоступны. Откройте ссылку из локального приложения заново.';
  } finally { $('refresh').disabled=false; }
}
function render(){
  const period=$('period').value;
  $('dates').hidden=period!=='custom';
  const to=period==='custom'?$('end').value:data.today;
  const from=period==='custom'?$('start').value:period==='all'?
    data.assignments.reduce((d,a)=>a.date<d?a.date:d,to):shift(to,1-Number(period));
  if (!from || !to || from>to || to>data.today) {
    $('content').hidden=true;
    $('subtitle').textContent='Укажите корректные даты выдачи до '+stamp(data.today)+' включительно.';
    return;
  }
  $('content').hidden=false;
  rows=selectRows(data,{from,to,subject:$('subject').value,person:$('person').value,last:$('view').value==='last'});
  const t=totals(rows);
  $('subtitle').textContent=stamp(from)+' — '+stamp(to)+'  ·  Задано: '+t.n+'  ·  Начато: '+t.tried+'  ·  Статус известен: '+pct(t.n?(t.n-t.unknown)/t.n:null);
  $('note').textContent='По дате выдачи · '+data.zone+' · Срез на '+new Date(data.asOf).toLocaleString('ru-RU',{timeZone:data.zone,dateStyle:'short',timeStyle:'short'})+' · '+$('view').selectedOptions[0].text+' · n — число заданий с баллами';
  $('cards').innerHTML=metrics.map(([key,title,glyph,caption],i)=>{
    const value=t[key];
    return '<button class="card" style="'+tone(i)+'" data-kpi="'+i+'"><span class="row">'+badge(glyph,i)+title+'<span class="arrow">'+icon('up',15)+'</span></span><span class="row value"><b>'+pct(value)+'</b>'+
      '<svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18" stroke="#edf1f0" stroke-width="5" fill="none"/>'+
      (value?'<circle cx="22" cy="22" r="18" transform="rotate(-90 22 22)" stroke="var(--tone)" stroke-width="5" stroke-linecap="round" fill="none" pathLength="100" stroke-dasharray="'+(100*value)+' 100"/>':'')+
      '</svg></span><small>'+caption(t)+'</small></button>';
  }).join('');
  $('checks').innerHTML=issues.map(([key,title,glyph,i,hint],j)=>
    '<button class="check" data-issue="'+j+'">'+badge(glyph,i)+'<span><strong>'+title+'</strong><small>'+hint+'</small></span><b>'+t[key]+'</b>'+icon('arrow',15)+'</button>').join('');
  buckets=series(rows,from,to);
  const groups=new Map();
  for (const r of rows) {
    if (!groups.has(r.a.person)) groups.set(r.a.person,[]);
    groups.get(r.a.person).push(r);
  }
  students=[...groups].map(([person,items])=>({person,items,name:items[0].a.name,
    subject:[...new Set(items.map(x=>subjectName(x.a.subject)))].join(', '),...totals(items)}));
  table();
  chart();
}
function table(){
  const q=$('query').value.toLowerCase().trim();
  const filtered=students.filter(s=>s.name.toLowerCase().includes(q)).sort((a,b)=>{
    const x=a[order],y=b[order];
    if (x===null || y===null) return (x===null)-(y===null);
    return direction*(typeof x==='string'?x.localeCompare(y,'ru'):x-y);
  });
  $('total').textContent=filtered.length;
  $('columns').innerHTML=cols.map(([k,l])=>'<th scope="col" aria-sort="'+(order===k?(direction===1?'ascending':'descending'):'none')+'"><button data-sort="'+k+'">'+l+(order===k?direction===1?' ↑':' ↓':'')+'</button></th>').join('');
  $('body').innerHTML=filtered.map(s=>{
    const initials=s.name.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('');
    const cells=['<button class="name" data-person="'+s.person+'"><span aria-hidden="true" class="avatar" style="'+tone((s.person-1)%5)+'">'+esc(initials)+'</span>'+esc(s.name)+'</button>',esc(s.subject),s.n,
      '<span class="num">'+pct(s.completion)+'</span><span class="meter" style="'+tone(0)+'"><i style="width:'+pct(s.completion)+'"></i></span>',
      '<span class="num">'+pct(s.quality)+'</span> <small>('+s.scored+')</small>',pct(s.punctuality),s.reviewed+' / '+s.tried,s.debt?'<strong class="debt">'+s.debt+'</strong>':'0'];
    return '<tr>'+cells.map((v,i)=>'<td data-label="'+cols[i][1]+'">'+v+'</td>').join('')+'</tr>';
  }).join('');
  $('noRows').hidden=filtered.length>0;
  $('noRows').textContent=students.length?'Совпадений нет.':'За этот период нет обязательных заданий. Измените период или фильтры.';
}
function bucketInfo(i){
  const b=buckets[i];
  $('chartinfo').textContent=short(b.start)+(b.end===b.start?'':' – '+short(b.end))+
    (b.n?'  ·  Выполнено '+b.done+' из '+b.n+'  ·  Качество '+pct(b.quality)+' (оценено: '+b.scored+')':'  ·  Нет заданий');
}
function chart(){
  if (!buckets.length || $('content').hidden) return;
  const el=$('chart'),w=el.clientWidth,h=el.clientHeight;
  const dx=(w-66)/Math.max(1,buckets.length-1);
  const x=i=>buckets.length===1?w/2:42+i*dx;
  const y=v=>14+(1-v)*(h-46);
  $('legend').innerHTML=metrics.slice(0,2).map((m,i)=>'<button style="'+tone(i)+'" data-line="'+i+'" aria-pressed="'+visible[i]+'">'+m[1]+'</button>').join('');
  if (!rows.length) {el.innerHTML='<p>Нет данных за выбранный период</p>';$('chartinfo').textContent='';return;}
  let svg='';
  for (let j=0;j<=4;j++) svg+='<text x="0" y="'+(y(j/4)+4)+'">'+j*25+'%</text><path d="M37 '+y(j/4)+'H'+(w-12)+'" stroke="#e5ebe9" stroke-dasharray="4 4"/>';
  buckets.forEach((b,i)=>{
    if (dx>=43 || i%2===0) svg+='<text x="'+x(i)+'" text-anchor="middle" y="'+(h-5)+'">'+short(b.start)+'</text>';
  });
  visible.forEach((on,k)=>{
    if(!on) return;
    let path='',dots='',start=true;
    buckets.forEach((b,i)=>{
      const v=b[metrics[k][0]];
      if (v===null){start=true;return;}
      path+=(start?'M':'L')+x(i)+' '+y(v);
      dots+='<circle cx="'+x(i)+'" cy="'+y(v)+'" r="4" fill="white" stroke-width="2.5"/>';
      start=false;
    });
    svg+='<g stroke="'+palette[k][0]+'"><path d="'+path+'" stroke-linejoin="round" stroke-width="3" fill="none"/>'+dots+'</g>';
  });
  el.innerHTML='<svg aria-hidden="true">'+svg+'</svg>'+buckets.map((b,i)=>{
    const left=Math.max(32,x(i)-dx/2),right=Math.min(w,x(i)+dx/2);
    return '<button class="hit" style="left:'+left+'px;width:'+(right-left)+'px" data-week="'+i+'" aria-label="'+short(b.start)+' — '+short(b.end)+', выполнение '+pct(b.completion)+', качество '+pct(b.quality)+'"></button>';
  }).join('');
  bucketInfo(buckets.length-1);
}
function details(title,hint,items){
  $('detailTitle').textContent=title;
  const grouped=new Map();
  for(const r of items) {
    if(!grouped.has(r.a)) grouped.set(r.a,[]);
    grouped.get(r.a).push(r);
  }
  const sets=[...grouped].sort(([a],[b])=>b.date.localeCompare(a.date));
  $('detailBody').innerHTML='<p>'+esc(hint)+'</p>'+(!sets.length?'<p>Подходящих заданий нет.</p>':'')+sets.map(([a,list],i)=>{
    const t=totals(list);
    return '<details '+(i===0?'open':'')+'><summary>'+esc(a.name)+' · '+esc(subjectName(a.subject))+' · '+stamp(a.date)+' · № '+a.number+' ('+t.n+')</summary>'+
      '<p>Срок: '+(a.deadline?stamp(a.deadline):'не задан')+' · Выполнено '+t.done+' из '+t.n+' · Качество '+pct(t.quality)+'</p>'+
      list.map(r=>'<div class="task"><b>№ '+r.number+'</b><span>'+(r.complete?'Выполнено':r.partial?'Частично':r.omitted?'Пропущено':'Нет сведений')+'</span><span>'+
      (r.score!==null?Number(r.score.toFixed(2))+' / 100':r.reviewed?'Проверено без балла':'Без оценки')+'</span><small>'+
      (r.pending?'Есть черновик · ':'')+(r.due?r.timely?'В срок':r.uncertain?'Срок под вопросом':r.complete?'Сдано позже':'Срок прошёл':'')+'</small></div>').join('')+'</details>';
  }).join('');
  $('detail').showModal();$('detail').scrollTop=0;
}
document.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button) return;
  const d=button.dataset;
  if(d.kpi!==undefined){
    const [,title,,caption,explain]=metrics[d.kpi];
    const t=totals(rows);
    details(title,caption(t)+'. '+explain(t),rows.filter([()=>true,r=>r.score!==null,r=>r.due,r=>r.complete||r.partial][d.kpi]));
  }
  if(d.issue!==undefined){
    const [,title,,,hint,fn]=issues[d.issue];
    details(title,hint+'.',rows.filter(fn));
  }
  if(d.person){const s=students.find(s=>s.person===Number(d.person));details(s.name,s.subject+' · Выполнение '+pct(s.completion)+' · Качество '+pct(s.quality),s.items);}
  if(d.sort){direction=order===d.sort?-direction:1;order=d.sort;table();document.querySelector('[data-sort="'+order+'"]').focus({preventScroll:true});}
  if(d.week!==undefined){const b=buckets[d.week];details(stamp(b.start)+' — '+stamp(b.end),'Задания по дате выдачи.',b.rows);}
  if(d.line!==undefined){const i=Number(d.line);visible[i]=!visible[i];if(!visible.some(Boolean))visible[1-i]=true;chart();document.querySelector('[data-line="'+i+'"]').focus();}
});
for(const event of ['mouseover','focusin']) $('chart').addEventListener(event,e=>{if(e.target.dataset?.week!==undefined)bucketInfo(e.target.dataset.week);});
for(const k of ['subject','person','period','start','end','view']) $(k).onchange=render;
$('query').oninput=table;
$('close').onclick=()=>$('detail').close();
$('print').onclick=()=>window.print();
$('refresh').onclick=loadData;
$('reset').onclick=()=>{
  for (const id of ['subject','person','view']) $(id).selectedIndex=0;
  $('period').value='56';$('query').value='';order='name';direction=1;visible=[true,true];render();
};
document.querySelectorAll('nav a').forEach(a=>a.onclick=e=>{
  e.preventDefault();
  document.querySelectorAll('nav a').forEach(n=>n.classList.toggle('active',n===a));
  if(a.hash==='#overview') window.scrollTo(0,0); else document.querySelector(a.getAttribute('href')).scrollIntoView();
});
document.querySelector('nav a').classList.add('active');
new ResizeObserver(chart).observe($('chart'));
loadData();

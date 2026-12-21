// Keep the original page available for older deep links and specialist tools.
export async function mountHome({contract,rows,root,levels,model,catalog,marker}){
  if(new URLSearchParams(location.search).has('classic')||
    !['','#map','#overview','#archive','#lessons','#ktp','#catalog','#main'].includes(location.hash))return;
  const {studentId,studentName,program}=contract;
  const map=marker&&document.querySelector(marker.dataset.legacyMap);
  const extra=marker?.dataset.legacyCatalog&&document.querySelector(marker.dataset.legacyCatalog);
  if(marker&&!map)return;
  const lessons=[...rows].sort((a,b)=>b.date.localeCompare(a.date));
  const home=document.createElement('atlas-student-home');
  const view=home.attachShadow({mode:'open'});
  function add(parent,tag,text,cls){
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text!=null)node.textContent=text;
    parent.append(node);
    return node;
  }
  function link(parent,label,href,primary=false){
    const a=add(parent,'a',label,primary?'btn primary':'btn');
    a.href=href;
    return a;
  }
  const slots=new Map();
  function materials(parent,row){
    const group=add(parent,'div',null,'actions');
    if(!slots.has(row.date))slots.set(row.date,[]);
    slots.get(row.date).push(group);
    for(const [label,path] of [['Пособие',row.href],['PDF',row.materials?.pdf],['TeX',row.materials?.tex],['Практикум',row.materials?.lab]]){
      if(typeof path!=='string'||!path)continue;
      const url=new URL(path,document.baseURI);
      if(url.origin===root.origin&&url.pathname.startsWith(root.pathname))link(group,label,url,label==='Пособие');
    }
  }
  const date=d=>d.split('-').reverse().join('.');
  const css=add(view,'link');
  css.rel='stylesheet';
  const styled=new Promise((resolve,reject)=>{css.onload=resolve;css.onerror=reject;});
  css.href=new URL('./atlas-home.css',import.meta.url);
  const shell=add(view,'div',null,'shell');
  const bar=add(shell,'header',null,'topbar');
  const brand=add(bar,'div',null,'brand');
  add(brand,'span','Σ','brand-mark');
  const name=add(brand,'div');
  add(name,'strong',studentName);
  add(name,'small',program);
  const tools=add(bar,'div',null,'actions');
  const main=add(shell,'main');
  const hero=add(main,'section',null,'hero');
  const title=add(hero,'div');
  const years=lessons.length?[...new Set([lessons.at(-1).date.slice(0,4),lessons[0].date.slice(0,4)])].join('–'):'';
  add(title,'p',studentName.split(' ').map(s=>s[0]).join('')+' / ATLAS / '+(studentId==='anna_bannova'?'2026–2028':years),'kicker');
  const exam=program.match(/[ЕО]ГЭ/i)?.[0];
  add(title,'h1',exam?'Карта подготовки к '+exam:'Карта занятий');
  add(title,'p',map?'В карте компетенций можно посмотреть, какие темы уже встречались на занятиях и по каким подтверждён уровень освоения.':'Материалы занятий по органической химии.','lead');
  const route=add(hero,'aside',null,'hero-aside');
  add(route,'p','Маршрут','kicker');
  add(route,'strong',studentId==='anna_bannova'?'02.10.2026 → 31.05.2028':program);
  if(lessons.length)add(route,'p','В архиве с '+date(lessons.at(-1).date));
  if(map){
    const ledger=add(main,'section',null,'ledger');
    for(const [label,value] of [['Компетенций',catalog.ids.size],['Изучались за курс',model.byId.size],
      ['Подтверждён уровень',levels.size],['Освоено · уровень 4',[...levels.values()].filter(x=>x.level===4).length],['Опубликовано занятий',lessons.length]]){
      const metric=add(ledger,'div',null,'metric');
      add(metric,'small',label);add(metric,'strong',value);
    }
  }
  const latest=add(main,'section',null,'latest');
  add(latest,'div','01 / LATEST','index');
  const heading=add(latest,'div');
  add(heading,'h2',lessons[0]?.title||'Занятий пока нет');
  if(lessons.length){
    add(heading,'p','Последнее занятие · '+date(lessons[0].date));
    materials(latest,lessons[0]);
  }
  const nav=add(main,'nav',null,'actions');
  const archive=add(main,'details');
  add(archive,'summary','Архив занятий · '+lessons.length);
  let month,tiles;
  for(const row of lessons){
    if(month!==row.date.slice(0,7)){
      month=row.date.slice(0,7);
      add(archive,'div',new Date(month+'-01T12:00Z').toLocaleString('ru',{month:'long',year:'numeric',timeZone:'UTC'}),'month');
      tiles=add(archive,'div',null,'tiles');
    }
    const card=add(tiles,'article');
    add(card,'small',date(row.date),'kicker');add(card,'h3',row.title);
    materials(card,row);
  }
  // The optional manifest contains only lesson dates and attempt numbers.
  // Never render paths, grades or feedback text supplied by an uploaded file.
  if(marker)void fetch(new URL('site/data/homework-reviews.json',root),{cache:'no-store'})
    .then(async response=>{
      if(response.status===404)return;
      if(!response.ok)throw Error();
      const data=await response.json();
      if(data.studentId!==studentId||data.version!==1||!Array.isArray(data.reviews))throw Error();
      for(const row of data.reviews){
        const {date:d,attempt:n}=row;
        if(!slots.has(d)||!/^\d{4}-\d\d-\d\d$/.test(d)||!Number.isInteger(n)||n<1||n>999)continue;
        const stem=d.slice(2).split('-').reverse().join('.')+'-review'+(n===1?'':'-attempt-'+n);
        for(const group of slots.get(d)){
          const pdf=new URL('review_docs/'+stem+'.pdf',root);
          const a=link(group,n===1?'Ревью ДЗ':'Ревью ДЗ · '+n,pdf);
          a.classList.add('review');
          a.setAttribute('aria-label','Ревью домашнего задания за '+date(d)+', попытка '+n+', PDF');
          group.insertBefore(a,group.querySelector('.btn:not(.primary):not(.review)'));
        }
      }
    }).catch(()=>add(heading,'p','Не удалось загрузить список ревью. Обновите страницу.'));
  function jump(target){
    if(target.tagName==='DETAILS')target.open=true;
    target.scrollIntoView();
    const focus=target.querySelector('summary')||target;
    focus.tabIndex=0;focus.focus({preventScroll:true});
  }
  function button(label,fn){add(tools,'button',label,'btn').onclick=fn;}
  button('Все занятия',()=>jump(archive));
  let ktp;
  if(map){
    button('Карта',()=>jump(map));
    const page=document.querySelector('a[href^="ktp.html"]');
    if(page)link(tools,'КТП',page.href);
    else if(contract.planning?.plan){
      ktp=add(main,'details');
      add(ktp,'summary','Календарно-тематический план');
      button('КТП',()=>jump(ktp));
      ktp.ontoggle=async()=>{
        if(!ktp.open||ktp.children.length>1)return;
        const list=add(ktp,'ol');
        try{
          const read=async path=>{
            const url=new URL(path,root);
            if(!url.href.startsWith(root.href))throw Error();
            return (await fetch(url,{cache:'no-store'})).json();
          };
          const [plan,state]=await Promise.all([read(contract.planning.plan),read(contract.planning.state).catch(()=>({}))]);
          for(const row of plan.lessons){
            const d=state.records?.[row.id]?.scheduledDate||row.plannedDate;
            add(list,'li',(d?date(d)+' · ':'')+row.topic);
          }
          if(!list.children.length)list.textContent='Темы плана пока не добавлены.';
        }catch{list.textContent='План временно недоступен.';}
      };
    }
    add(main,'slot').name='map';
    if(extra)add(main,'slot').name='catalog';
  }
  if(studentId==='nadya_klimenko'){
    link(nav,'Математическое мышление','mathematical-thinking.html');
    link(nav,'Наглядная геометрия','visual-geometry.html');
  }
  if(studentId==='xenia_klykova')link(nav,'Химия','../chemistry/site/index.html');
  if(studentId==='chemistry')link(nav,'Математика','../../site/index.html');
  if(studentId==='sofya_luzianina')link(nav,'Лаборатория','laboratory.html');
  if(document.getElementById('practiceSection'))link(nav,'Практика','?classic=1#practiceSection');
  for(const [id,label] of [['labs','Цифровая лаборатория'],['diagnostics','Диагностика'],['focus','Следующий фокус']]){
    if(document.getElementById(id)&&document.querySelector('a[href="#'+id+'"]'))link(nav,label,'?classic=1#'+id);
  }
  if(!nav.children.length)nav.hidden=true;
  const footer=add(shell,'footer');
  link(footer,'Исходный кабинет','?classic=1');
  const oldArchive=document.querySelector('a[href^="lessons.html"],a[href^="archive.html"]');
  if(oldArchive)link(footer,'Отдельная страница архива',oldArchive.href);
  const theme=add(tools,'button',null,'btn');
  function paint(dark){
    home.dataset.theme=dark?'dark':'light';
    theme.textContent=dark?'Светлая тема':'Тёмная тема';
    document.body.style.backgroundColor=dark?'#111311':'#f4f2ec';
  }
  theme.onclick=()=>{paint(home.dataset.theme!=='dark');try{localStorage.setItem('atlas-home-theme',home.dataset.theme);}catch{}};
  home.hidden=true;
  document.body.append(home);
  try{await styled;}catch(error){home.remove();throw error;}
  add(document.head,'style',`
    body[data-atlas-home]{display:block!important;margin:0!important;padding:0!important;max-width:none!important}
    body[data-atlas-home]>:not(atlas-student-home):not(dialog[open]){display:none!important}
    body[data-atlas-home]::before,body[data-atlas-home]::after{display:none!important}
    atlas-student-home>#map{display:block;width:100%;margin:16px auto;max-width:100%;box-sizing:border-box}
  `);
  if(map){map.slot='map';home.append(map);}
  if(extra){extra.slot='catalog';home.append(extra);}
  let mode=document.documentElement.dataset.theme;
  try{mode=localStorage.getItem('atlas-home-theme')||mode;}catch{}
  paint(mode==='dark');
  // The map header may reference a section that remains on the original page.
  for(const a of home.querySelectorAll('[data-heatmap-switcher] a[href^="#"]')){
    if(!home.contains(document.getElementById(a.hash.slice(1))))a.href='?classic=1'+a.hash;
  }
  document.body.dataset.atlasHome=studentId;
  home.hidden=false;
  const target={'#archive':archive,'#lessons':archive,'#map':map,'#catalog':extra,'#ktp':ktp}[location.hash];
  if(target)jump(target);
}

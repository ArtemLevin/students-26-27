import {nextLesson,lessonAction} from './plans.mjs';
import {subjectName} from './aggregate.mjs';
import {solutionQuality,sourceControl,evidenceLabel,project,summary,grouped,repeated,activity,activityGroups,competencyGroups,reviewState,reviewAudit,recentChange,workQueue,inWindow,operationsStart} from './analytics.mjs';
const token=location.hash.slice(1);
if(!globalThis.HAOS_SNAPSHOT)history.replaceState(null,'','/');
const $=id=>document.getElementById(id);
const statusNames={UNKNOWN:'Нет сведений',NOT_PRESENTED:'Не предъявлено',UNREADABLE:'Неразборчиво',
  CORRECT:'Верно',CORRECT_WITH_MINOR_NOTATION:'Верно с замечанием к записи',
  INCORRECT:'Неверно',INCOMPLETE:'Не завершено',MISSING_REQUIRED_ELEMENT:'Пропущен обязательный элемент',
  PARTIALLY_CORRECT:'Частично верно',CORRECT_ANSWER_WRONG_REASONING:'Ответ верный, в решении ошибка'};
const answers={correct:'верный',incorrect:'неверный',missing:'отсутствует',unknown:'нет сведений',not_applicable:'не требуется'};
const causes={'ALG-SIGN':'Знак','ALG-DISTRIBUTION':'Раскрытие скобок','ALG-EQUIVALENCE':'Равносильность',
  'ALG-CANCEL':'Сокращение','ALG-DOMAIN':'ОДЗ','CALC-ARITH':'Вычисления','FORM-RECALL':'Воспроизведение формулы',
  'GEO-JUSTIFY':'Обоснование','GEO-THEOREM':'Теорема','PROB-ENUMERATION':'Перебор исходов',
  'PROB-DENOMINATOR':'Число исходов','LOGIC-INFERENCE':'Логический вывод',NOTATION:'Запись'};
const format=n=>n.toLocaleString('ru-RU');
const ratio=(x,n)=>n?format(x)+' из '+format(n):'—';
const pct=(x,n)=>n?(100*x/n).toLocaleString('ru',{maximumFractionDigits:1})+'%':'—';
const month=d=>new Date(d+'-01T12:00Z').toLocaleDateString('ru',{month:'short',year:'2-digit',timeZone:'UTC'});
const el=(tag,text,cls)=>{
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(cls)node.className=cls;
  return node;
};
function options(id,title,entries){
  const prior=$(id).value;
  $(id).replaceChildren(new Option(title,''),...entries.map(([key,label])=>new Option(label,key)));
  if(entries.some(([key])=>key===prior))$(id).value=prior;
}
function row(title,value){
  const r=el('div',undefined,'row');
  r.append(el('span',title),el('b',value));
  return r;
}
function line(title,detail,value,action){
  const button=el('button',undefined,'line'),left=el('div',title);
  left.append(el('small',detail));
  button.append(left,el('strong',value));
  button.onclick=action;
  return button;
}
let hasSources=false;
let data=[],works=[],materials=[],selectedWork=null,limit=20;
const auditNames={noReview:'Нет ревью',partialReview:'Неполное ревью',emptyReview:'Без оценок',fullReview:'Полные данные',issue:'Проверить файлы'};
const filters={wrongSolution:'Неверные решения',partialSolution:'Частично верные решения',known:'Есть сведения',assessed:'Есть разбор',presented:'Предъявлено',improved:'Исправлено',
  overdue:'Срок прошёл',...auditNames,...statusNames};
const tests={wrongSolution:i=>i.solution==='incorrect',partialSolution:i=>i.solution==='partial',known:i=>i.status!=='UNKNOWN',assessed:i=>!!i.solution,
  presented:i=>!['UNKNOWN','NOT_PRESENTED'].includes(i.status),improved:i=>i.improved,overdue:i=>i.overdue};
let selectedSkill='',selectedMap=null;
function heatmap(){
  const groups=competencyGroups(works);
  $('heatmap').hidden=!works.some(w=>w.subject==='math');
  $('links').replaceChildren();
  const linked=groups.reduce((n,g)=>n+g.n,0);
  $('mapCount').textContent=linked?'Связано задач — '+format(linked)+' · учеников — '+new Set(groups.map(g=>g.student)).size+
    ' · с оценкой решения — '+groups.reduce((n,g)=>n+g.assessed,0):'Нет однозначных совпадений с картами занятий в выбранных работах.';
  for(const g of groups){
    const detail=g.id+' · работ — '+g.lessons.size+(g.assessed?
      ' · верно — '+g.correct+' · частично — '+g.partial+' · неверно — '+g.incorrect:' · нет оценки решения');
    $('links').append(line(g.display+' · '+g.title,detail,'Разобрано '+ratio(g.assessed,g.n),()=>drill('','', '',g)));
  }
}
function activities(){
  const {total,labeled,groups}=activityGroups(works);
  $('activities').hidden=!total;
  $('coverage').textContent='Распознано задач — '+ratio(labeled,total)+' · без темы — '+format(total-labeled);
  const topics=[...new Set(groups.map(g=>g.topic))].sort((a,b)=>a.localeCompare(b,'ru'));
  options('topic','Все темы',topics.map(t=>[t,t]));
  $('skills').replaceChildren();
  for(const g of groups){
    if($('topic').value && $('topic').value!==g.topic)continue;
    const evidence=g.assessed?'Работ с разбором — '+g.lessons.size+' · верно — '+(g.assessed-g.partial-g.incorrect)+
      ' · частично — '+g.partial+' · неверно — '+g.incorrect:'Нет разобранных решений';
    $('skills').append(line(g.topic+' · '+g.skill,evidence,'Разобрано '+ratio(g.assessed,g.n),()=>drill('','',g.skill)));
  }
  if(!groups.length)$('skills').append(el('p','В выбранных заданиях тема пока не распознана.'));
}
$('topic').onchange=activities;
const planNames={repeat:'Повтор в разные даты',single:'Одна дата',inspect:'Уточнить навык',
  check:'Позже решено верно',fixed:'Исправлено на пересдаче'};
let selectedPlan=null,selectedDay='';
function planning(plans=nextLesson(works)){
  const counts=Object.entries(planNames).map(([k,name])=>[k,name+' · '+plans.filter(g=>g.kind===k).length]);
  options('planKind','Все рекомендации · '+plans.length,counts);
  const visible=plans.filter(g=>!$('planKind').value||g.kind===$('planKind').value);
  $('suggestions').replaceChildren();
  $('planHint').textContent=visible.length?
    'По последним оценённым решениям за выбранный период независимо от фильтра попыток. Выберите строку, чтобы увидеть задания.':
    plans.length?'В этой категории нет рекомендаций.': 'В выбранных работах нет подтверждённых затруднений или исправлений. Проверьте охват ревью.';
  for(const g of visible){
    const title=g.display+' · '+(g.skill?g.topic+' · '+g.skill:subjectName(g.subject))+' · '+g.last;
    const evidence=g.kind==='fixed'?'Исправлено заданий — '+g.items.size:
      'Разобрано — '+g.items.size+' · частично — '+g.partial+' · неверно — '+g.incorrect+' · дат с затруднениями — '+g.difficultyDates;
    const button=line(title,lessonAction(g),planNames[g.kind],()=>drill('','','',null,{...g,title}));
    button.append(el('small',evidence,'evidence'));
    $('suggestions').append(button);
  }
}
$('planKind').onchange=()=>planning();
function clearSearch(){
  selectedDay='';
  selectedWork=null;
  selectedPlan=null;
  selectedSkill='';selectedMap=null;
  $('query').value=$('status').value='';
  limit=20;
}
// Local navigation keeps the access token and student identifiers out of the URL.
const sections=[...document.querySelectorAll('nav button[data-page]')];
let activePage='home',returnPage='home',returnItem=null;
function showSection(name,move=true){
  activePage=name;
  for(const tab of sections){
    const active=tab.dataset.page===name;
    $(tab.dataset.page).hidden=!active;
    if(active)tab.setAttribute('aria-current','page');
    else tab.removeAttribute('aria-current');
  }
  if(move){
    sections.find(t=>t.dataset.page===name).focus({preventScroll:true});
    window.scrollTo(0,0);
  }
}
// Switching tabs does not reset the journal. Only an explicit drill-down
// or a new selection replaces its context. Keep scroll state in memory.
let journalScroll=0;
for(const tab of sections)tab.onclick=()=>{
  const target=tab.dataset.page;
  if(activePage===target){window.scrollTo(0,0);return;}
  if(activePage==='journal')journalScroll=window.scrollY;
  showSection(target);
  if(target==='journal')window.scrollTo(0,journalScroll);
};
$('return').onclick=()=>{
  journalScroll=window.scrollY;
  showSection(returnPage);
  if(returnItem?.isConnected&&returnItem.getClientRects().length){
    returnItem.focus();returnItem.scrollIntoView({block:'center'});
  }
};
function findStudents(){
  const normalize=s=>s.toLowerCase().replaceAll('ё','е').trim();
  const search=normalize($('find').value);
  let count=0;
  for(const item of $('roster').children){
    item.hidden=!$('person').value&&!normalize(item.dataset.name).includes(search);
    if(!item.hidden)count++;
  }
  $('notFound').hidden=!!count;
  $('compare').hidden=$('changeHelp').hidden=!count;
}
$('find').oninput=findStudents;
let rosterOrigin='';
$('everyone').onclick=()=>{
  const origin=rosterOrigin;
  selectPerson('');
  const item=[...$('roster').children].find(row=>row.dataset.group===origin&&!row.hidden);
  if(item){
    item.querySelector('button').focus({preventScroll:true});
    item.scrollIntoView({block:'center'});
  }
  rosterOrigin='';
};
function drill(status='',query='',skill='',map=null,plan=null,work=null,day=''){
  selectedDay=day;
  selectedWork=work;
  selectedPlan=plan;
  selectedMap=map;
  selectedSkill=skill;
  $('query').value=query;
  $('status').value=status;
  records();
  if(activePage!=='journal'){
    returnPage=activePage;
    returnItem=document.activeElement;
    $('return').textContent=activePage==='analysis'?'К аналитике':'К обзору';
    showSection('journal');
  }
  if(work&&$('list').firstElementChild?.matches('details')){
    $('list').firstElementChild.open=true;
    $('list').firstElementChild.scrollIntoView({block:'start'});
  }
}
function selectPerson(student){
  $('person').value=student;
  clearSearch();
  render();
  showSection('home');
}
function trend(){
  const quality=$('metric').value==='quality';
  const colors=quality?['#086c5b','#e4a462','#bb5960']:['#086c5b','#e2a565','#e4eeec'];
  const names=quality?['Верно','Частично','Неверно']:['Предъявлено','Не предъявлено','Нет данных'];
  $('legend').replaceChildren(...names.map((label,k)=>{
    const l=el('span',label);
    l.style.setProperty('--swatch',colors[k]);
    return l;
  }));
  const by=grouped(works,w=>w.date.slice(0,$('period').value?10:7)).sort((a,b)=>a.id.localeCompare(b.id));
  const max=Math.max(1,...by.map(g=>quality?g.assessed:g.n));
  $('chart').replaceChildren();
  for(const g of by){
    const values=quality?[g.correct,g.partial,g.incorrect]:[g.presented,g.absent,g.n-g.known];
    const total=quality?g.assessed:g.n;
    const button=el('button',undefined,'column'),plot=el('div',undefined,'plot'),stack=el('div',undefined,'stack');
    stack.style.height=100*total/max+'%';
    for(const [k,v] of values.entries()){
      const part=el('i');
      part.style.height=100*v/(total||1)+'%';
      part.style.background=colors[k];
      stack.append(part);
    }
    plot.append(stack);
    const day=g.id.length===10;
    const label=/^\d{4}-\d\d$/.test(g.id)&&Number.isFinite(Date.parse(g.id+'-01'))?month(g.id):g.id.slice(5).split('-').reverse().join('.');
    button.title=g.id+' · '+names.map((s,k)=>s+' '+values[k]).join(' · ');
    button.setAttribute('aria-label',button.title);
    button.append(el('b',total?values[0]+' / '+total:'—'),plot,el('small',label||g.id));
    button.onclick=()=>{
      if(day)drill(quality?'assessed':'',g.id);
      else{$('period').value=g.id;clearSearch();render();}
    };
    $('chart').append(button);
  }
  $('chartHint').textContent=(quality?'Верно / разобрано. ':'Предъявлено / пунктов в чек-листах. ')+
    ($('period').value?'Выберите день для просмотра работ.':'Выберите месяц для разбивки по дням.');
}
function indicators(s){
  $('cards').replaceChildren();
  for(const [title,value,detail] of [
    ['Чек-листы',format(s.works),'С ревью — '+s.reviewed+' из '+s.works],
    ['Предъявлено',ratio(s.presented,s.n),'Без сведений — '+(s.n-s.known)],
    ['Проверено',format(s.assessed),'Частично — '+s.partial+' · неверно — '+s.incorrect],
    ['Верно',pct(s.correct,s.assessed),s.assessed?ratio(s.correct,s.assessed)+' проверенных':'Нет оценённых решений']
  ]){
    const card=el('article');
    card.append(title,el('b',value),el('small',detail));
    $('cards').append(card);
  }
  if(works.some(w=>w.date<operationsStart)){
    $('cards').lastElementChild.append(el('small','В архиве могли разбирать только ошибки.','attention'));
  }
  const meter=el('div',undefined,'meter');
  for(const n of [s.correct,s.partial,s.incorrect]){
    const part=el('span');
    part.style.width=100*n/(s.assessed||1)+'%';
    meter.append(part);
  }
  $('quality').replaceChildren(row('Верные решения',ratio(s.correct,s.assessed)),meter,
    el('small','Частично верно — '+s.partial+' · неверно — '+s.incorrect),
    row('Верные ответы',ratio(s.answer,s.answers)),el('small','Среди пунктов с известным или явно пропущенным ответом'),
    row('Неразборчиво',format(s.unreadable)),row('Исправлено при пересдаче',format(s.improved)),row('Охват данными',pct(s.known,s.n)),row('Без сведений о результате',format(s.n-s.known)));
  const audit=reviewAudit(works);
  $('reviewHint').textContent='Работ — '+works.length+' · пунктов без статуса внутри ревью — '+format(audit.gaps)+
    '. Для неполных ревью показаны только пропуски. Отсутствие JSON не говорит о сдаче задания.';
  $('reviewAudit').replaceChildren();
  for(const [key,title] of Object.entries(auditNames)){
    const button=el('button',title);
    button.append(el('b',format(audit[key])));
    button.disabled=!audit[key];
    button.onclick=()=>drill(key);
    $('reviewAudit').append(button);
  }
  $('follow').replaceChildren();
  for(const [title,key,n,caption] of [
    ['Не предъявлено','NOT_PRESENTED',s.absent,'отмечено явно'],
    ['Срок прошёл','overdue',s.deadlines?s.overdue:null,s.deadlines?'обязательные пункты для сверки':'нет сроков обязательных пунктов'],
  ]){
    const button=el('button',title);
    button.append(el('b',n===null?'—':format(n)),el('small',caption));
    button.onclick=()=>drill(key);
    button.disabled=!n;
    $('follow').append(button);
  }
}
// The calendar has its own month selector. Browsing dates must not narrow
// the teacher's period, trend or evidence for the next lesson.
let calendarOwner='';
function openLessonDay(date){
  const matches=works.filter(w=>w.date===date);
  drill('','','',null,null,matches.length===1?matches[0]:null,date);
}
function calendar(){
  const key=$('calMonth').value;
  const grid=$('days');
  grid.replaceChildren();
  if(!key)return;
  const [year,m]=key.split('-').map(Number);
  const first=new Date(Date.UTC(year,m-1,1));
  const count=new Date(Date.UTC(year,m,0)).getUTCDate();
  const byDay=new Map(grouped(works,w=>w.date).map(g=>[g.id,g]));
  for(const name of ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'])grid.append(el('span',name,'weekday'));
  for(let i=0;i<(first.getUTCDay()+6)%7;i++)grid.append(el('span'));
  for(let day=1;day<=count;day++){
    const date=key+'-'+String(day).padStart(2,'0'),g=byDay.get(date);
    if(!g){grid.append(el('span',day));continue;}
    const complete=g.known===g.n&&g.n>0&&!g.issues;
    const button=el('button',day,'day '+(complete?'full':g.known?'some':'none'));
    button.append(el('span',complete?'✓':g.known?'◐':'○'));
    button.title=dateLabel(date)+' · чек-листов — '+g.works+' · со статусом — '+ratio(g.known,g.n);
    button.setAttribute('aria-label',button.title);
    button.onclick=()=>openLessonDay(date);
    grid.append(button);
  }
}
$('calMonth').onchange=calendar;
$('allStats').onclick=()=>showSection('analysis');
$('studentExternal').onclick=()=>showSection('outside');
$('allPlans').onclick=()=>{
  $('planKind').value='';
  planning();
  showSection('analysis');
  $('planning').scrollIntoView({block:'center'});
  $('planKind').focus({preventScroll:true});
};
function studentProfile(student,external,plans){
  $('studentActions').hidden=!student;
  $('profile').hidden=!student||!works.length;
  $('studentExternal').hidden=!external.length;
  $('studentExternal').textContent='Внешние работы · '+external.length+' →';
  if(!student||!works.length){calendarOwner='';return;}
  const dates=grouped(works,w=>w.date).sort((a,b)=>b.id.localeCompare(a.id));
  const months=[...new Set(dates.map(g=>g.id.slice(0,7)))];
  const picker=$('calMonth');
  const previous=calendarOwner===student?picker.value:'';
  calendarOwner=student;
  picker.replaceChildren(...months.map(key=>new Option(new Date(key+'-01T12:00Z')
    .toLocaleDateString('ru',{month:'long',year:'numeric',timeZone:'UTC'}),key)));
  picker.value=months.includes(previous)?previous:months[0];
  calendar();
  const history=$('progressDays');
  history.replaceChildren();
  const recent=dates.filter(g=>g.assessed).slice(0,6);
  for(const g of recent){
    const button=el('button',dateLabel(g.id),'historyRow');
    const bar=el('span',undefined,'meter'),fill=el('span');
    fill.style.width=100*g.correct/(g.assessed||1)+'%';
    bar.append(fill);
    button.append(bar,el('strong',ratio(g.correct,g.assessed)));
    button.onclick=()=>openLessonDay(g.id);
    history.append(button);
  }
  $('progressNote').textContent=!recent.length?'Пока нет проверенных решений. Даты выдачи заданий отмечены в календаре.':recent.length<2?
    'Для сравнения нужны хотя бы две даты с проверенными решениями.':
    'Длина полосы показывает долю верных решений. Учитывайте число проверенных пунктов.';
  const list=$('priorities');
  list.replaceChildren();
  $('allPlans').hidden=!plans.length;
  $('focusHint').textContent=plans.length?
    'По последним проверенным решениям, включая пересдачи. Выберите рекомендацию, чтобы увидеть задания.':
    works.some(w=>w.items.some(i=>i.solution))?'По проверенным пунктам затруднений не выявлено.':
    'Пока нет оценённых решений. Проверьте поступившие работы, чтобы определить темы для повторения.';
  for(const g of plans.slice(0,3)){
    const title=(g.skill?g.topic+' · '+g.skill:subjectName(g.subject)||'Разбор работы')+' · '+dateLabel(g.last);
    const label=g.kind==='repeat'?'Повторяется · дат — '+g.difficultyDates:planNames[g.kind];
    const item=line(title,lessonAction(g),label,()=>drill('','','',null,{...g,title}));
    if(g.partial+g.incorrect)item.firstChild.append(el('small','Частично — '+g.partial+' · неверно — '+g.incorrect,'attention'));
    list.append(item);
  }
}

function changeCell(g){
  const cell=el('td','—','flat');
  cell.dataset.label='Динамика';
  const change=recentChange(g.rows);
  if(!change)return cell;
  const {prior,last,delta}=change;
  const symbol=delta>0?'↑':delta<0?'↓':'→';
  const value=delta&&Math.abs(delta)<0.1?'<0,1':Math.abs(delta).toLocaleString('ru',{maximumFractionDigits:1});
  cell.className=delta>0?'rise':delta<0?'fall':'flat';
  cell.textContent=symbol+' '+value+' п. п.';
  cell.append(el('small',prior.correct+'/'+prior.n+' → '+last.correct+'/'+last.n));
  cell.title=[prior,last].map(d=>dateLabel(d.id)+' · '+ratio(d.correct,d.n)).join(' → ');
  return cell;
}
function comparison(){
  const selected=$('person').value;
  $('roster').replaceChildren();
  $('peopleTitle').textContent=selected?'Работы по предметам':'Ученики';
  $('who').textContent=selected?'Предмет':'Ученик';
  $('rosterTools').hidden=!!selected;
  $('peopleHint').textContent=(selected?'Выберите предмет, чтобы открыть работы.':'Выберите ученика, чтобы открыть карточку.')+
    ' Охват — доля пунктов с известным статусом.';
  const groups=grouped(works,w=>selected?w.subject:w.student);
  for(const g of groups){
    g.name=selected?(subjectName(g.id)||'Без предмета'):g.rows[0].display;
    g.latest=g.rows.map(w=>w.date).sort().at(-1);
    g.missing=reviewAudit(g.rows).noReview;
  }
  const order=selected?'name':$('order').value;
  groups.sort((a,b)=>{
    const by=order==='date'?b.latest.localeCompare(a.latest):order==='missing'?b.missing-a.missing:
      order==='errors'?b.incorrect-a.incorrect:0;
    return by||a.name.localeCompare(b.name,'ru');
  });
  for(const g of groups){
    const tr=el('tr'),button=el('button',g.name),name=el('td');
    tr.dataset.name=g.name+' '+g.id;
    tr.dataset.group=button.dataset.group=g.id;
    tr.onclick=()=>{
      if(!selected){rosterOrigin=g.id;return selectPerson(g.id);}
      $('subject').value=g.id||'';clearSearch();render();drill();
    };
    name.append(button);
    const review=el('td',ratio(g.reviewed,g.works)),coverage=el('td',pct(g.known,g.n));
    const quality=el('td',ratio(g.correct,g.assessed));
    review.dataset.label='С ревью';
    coverage.dataset.label='Охват';
    quality.dataset.label='Верно';
    if(g.assessed)quality.append(el('small','Неверно — '+g.incorrect+' · частично — '+g.partial));
    const bar=el('progress');
    bar.setAttribute('aria-label','Охват данными');
    bar.max=g.n||1;bar.value=g.known;
    if(g.n)coverage.append(bar);
    tr.append(name,el('td',dateLabel(g.latest)),review,coverage,quality,changeCell(g));
    $('roster').append(tr);
  }
  findStudents();
}
$('order').onchange=comparison;
function profiles(){
  const selected=$('person').value;
  comparison();
  const patterns=repeated(works);
  $('patterns').replaceChildren();
  for(const g of patterns){
    $('patterns').append(line(causes[g.type]||statusNames[g.type]||g.type,
      (selected?'':g.display+' · ')+subjectName(g.subject)+' · пунктов '+g.count,
      g.lessons.size+' раб.',()=>{
        $('subject').value=g.subject;
        selectPerson(g.student);
        drill(g.type);
      }));
  }
  if(!patterns.length)$('patterns').append(el('p','За выбранный период повторов не обнаружено.'));
}
function dateLabel(name){
  return name.replace(/^(\d{4})-(\d\d)-(\d\d)/,'$3.$2.$1');
}
// Counts use the current search and drill-down before applying a status.
// They refer to items, so a partially reviewed checklist can contribute to
// more than one count without being duplicated in the journal.
const quickButtons=[...$('quick').querySelectorAll('button')];
function matchesStatus(i,key){
  return !key||(Object.hasOwn(tests,key)?tests[key](i):i.status===key||i.cause===key);
}
for(const button of quickButtons){
  button.dataset.label=button.textContent;
  button.onclick=()=>{
    $('status').value=button.dataset.key;
    records();
  };
}
$('removeScope').onclick=()=>{
  selectedDay=selectedSkill='';
  selectedPlan=selectedMap=selectedWork=null;
  records();
  $('query').focus({preventScroll:true});
};
function taskRow(i){
  const li=el('li');
  li.append(el('small',[(i.practiceDate||''),i.stream==='exercise'?'Задача':'Формула',i.number+(i.part?'.'+i.part:''),i.dueAt?'· срок '+i.dueAt:''].join(' ')),el('p',i.statement));
  if(i.competency)li.append(el('small','Heatmap · возможная связь · '+i.competency.title+' · '+i.competency.id));
  for(const [k,r] of i.attempts.entries()){
    const verdict=(i.attempts.length>1?'Попытка '+(k+1)+' · ':'')+statusNames[r.status]+(r.answer?' · ответ '+answers[r.answer]:'')+
      (r.cause?' · '+(causes[r.cause]||r.cause):'');
    li.append(el('em',verdict,r.solution==='incorrect'?'wrong':r.solution==='partial'?'attention':!r.solution?'unknown':''));
  }
  return li;
}
function journalEntry(w,items){
  const details=el('details'),head=el('summary');
  const filtered=items.length<w.items.length;
  const summaryText=w.review?'Со статусом — '+ratio(w.items.filter(i=>i.status!=='UNKNOWN').length,w.items.length):'Нет ревью';
  head.append(el('b',w.display+' · '+dateLabel(w.date)),el('small',subjectName(w.subject)||''),
    el(w.issue?'aside':'span',w.issue||(filtered?'Отобрано — '+ratio(items.length,w.items.length):summaryText)));
  if(!w.review&&!w.issue)head.lastChild.className='pending';
  details.append(head,observation(w));
  const ul=el('ul');
  if(filtered){
    const toggle=el('button',undefined,'expandWork');
    const chosen=new Set(items);
    function showAll(full){
      toggle.setAttribute('aria-expanded',String(full));
      toggle.textContent=full?'Только отобранные пункты · '+items.length:'Весь чек-лист · '+w.items.length;
      ul.replaceChildren(...(full?w.items:items).map(i=>{
        const li=taskRow(i);
        if(full&&chosen.has(i)){
          li.className='match';
          li.firstChild.prepend('По фильтру · ');
        }
        return li;
      }));
    }
    toggle.onclick=()=>showAll(toggle.getAttribute('aria-expanded')!=='true');
    showAll(false);
    details.append(toggle);
  }else ul.append(...items.map(taskRow));
  details.append(ul);
  return details;
}
function records(restart=true){
  if(restart){limit=20;journalScroll=0;}
  const q=$('query').value.trim().toLowerCase(),key=$('status').value;
  const list=[];
  const audit=Object.hasOwn(auditNames,key);
  const counts=new Map(quickButtons.map(b=>[b.dataset.key,0]));
  for(const w of works){
    if(selectedDay&&selectedDay!==w.date)continue;
    if(selectedWork&&selectedWork!==w)continue;
    const all=[w.name,dateLabel(w.name),w.student,w.display,subjectName(w.subject)||''].some(s=>s.toLowerCase().includes(q));
    const candidates=w.items.filter(i=>(!selectedPlan||selectedPlan.items.has(i)) && (!selectedMap||(selectedMap.student===w.student&&selectedMap.id===i.competency?.id)) &&
      (!selectedSkill||activity(w.subject,i)?.skill===selectedSkill) && (all||[i.statement,i.practiceDate||''].some(s=>s.toLowerCase().includes(q))));
    for(const [code,n] of counts)counts.set(code,n+candidates.filter(i=>matchesStatus(i,code)).length);
    if(audit&&reviewState(w)!==key)continue;
    const items=candidates.filter(i=>audit?key!=='partialReview'||i.status==='UNKNOWN':matchesStatus(i,key));
    if(items.length||(!selectedPlan&&!selectedMap&&!selectedSkill&&!w.items.length&&all&&(!key||key==='issue')))list.push({w,items});
  }
  for(const button of quickButtons){
    const code=button.dataset.key,number=counts.get(code);
    button.setAttribute('aria-pressed',String(code===key));
    button.disabled=!!code&&!number&&code!==key;
    button.replaceChildren(button.dataset.label,el('b',format(number)));
  }
  const context=selectedPlan?.title||(selectedMap?selectedMap.display+' · '+selectedMap.title:selectedSkill)||
    (selectedWork?selectedWork.display+' · '+dateLabel(selectedWork.name):selectedDay?dateLabel(selectedDay):'');
  $('removeScope').hidden=!context;
  $('removeScope').textContent='Снять ограничение выборки ×';
  $('removeScope').setAttribute('aria-label','Снять ограничение по выборке «'+context+'»');
  $('scope').textContent=(context?context+' · ':'')+(audit?auditNames[key]+' · ':'')+'Работ — '+list.length+' · пунктов — '+format(list.reduce((n,r)=>n+r.items.length,0));
  const container=$('list');
  if(restart)container.replaceChildren();
  const start=container.childElementCount;
  for(const {w,items} of list.slice(start,limit))container.append(journalEntry(w,items));
  if(!list.length)container.append(el('p','Работ не найдено. Измените фильтры или очистите поиск.','panel'));
  $('more').hidden=list.length<=limit;
  if(!restart)container.children[start]?.querySelector('summary')?.focus({preventScroll:true});
}
const sourceLabels={unbound:'Привязка не подтверждена · сверить условия',pending:'Проверить наличие JSON и результат импорта',
  invalid:'Проверить формат и служебный блок',count:'Число пунктов расходится · сверить нумерацию',
  conflict:'Сверить материал с сохранённым JSON','missing-checklist':'Найти исходный чек-лист',
  'ambiguous-checklist':'Найдено несколько подходящих чек-листов',linked:'JSON совпадает',manual:'Связь по ссылке в ведомости'};

function materialEntry({file:f,duplicate}){
  const detail=f.external?' · внешняя работа':f.lesson?' · занятие '+f.lesson+(f.lesson<operationsStart?' (архив)':''):'';
  const entry=row(f.path,(sourceLabels[f.state]||'Проверить источник')+detail+
    (f.attempt>1?' · попытка '+f.attempt:'')+(duplicate?' · возможный дубль':''));
  const parts=f.path.split('/');
  if(parts[0]===f.student&&parts.length>1&&parts.every(p=>p&&p!=='.'&&p!=='..')){
    const link=el('a',f.path);
    link.href='https://github.com/ArtemLevin/students-26-27/blob/main/students/'+parts.map(encodeURIComponent).join('/');
    link.target='_blank';link.rel='noopener noreferrer';
    entry.firstChild.replaceWith(link);
  }
  if(f.state==='unbound'&&Number.isInteger(f.conditions)){
    const info=el('div',undefined,'recovery');
    info.append(el('small',!f.conditions?'Нет размеченных условий. Сверьте первоисточник.':
      !f.matches?'Нет точных совпадений по условию и номеру. Проверьте вариант или внешний источник.':
      'Возможных занятий — '+f.matches+' · связь и оценки не записаны'));
    for(const hit of f.candidates){
      if(!/^\d{4}-\d\d-\d\d[\w-]*$/.test(hit.lesson))continue;
      const link=el('a',hit.lesson+' · совпало '+ratio(hit.numbers.length,f.conditions)+' · № '+hit.numbers.join(', '));
      link.href='https://github.com/ArtemLevin/students-26-27/blob/main/students/'+encodeURIComponent(f.student)+'/homework/'+hit.lesson+'/checklist-input.json';
      link.target='_blank';link.rel='noopener noreferrer';
      info.append(link);
    }
    entry.append(info);
  }
  return entry;
}
function controlView(files,mode){
  $('issues').hidden=true;
  $('control').hidden=mode==='archive'||!hasSources;
  if($('control').hidden)return;
  const report=sourceControl(files);
  $('issues').textContent=format(report.problems);
  $('issues').hidden=!report.problems;
  $('issues').setAttribute('aria-label','Проверить файлов — '+report.problems);
  $('sourceStats').replaceChildren();
  for(const [title,c] of [['Чек-листы',report.checklist],['Ревью',report.review]]){
    const box=el('div');
    box.append(el('small',title),el('b',pct(c.registered,c.total)),
      el('small',c.total?'Связано '+ratio(c.registered,c.total)+' · вручную '+c.manual:'Нет материалов'));
    $('sourceStats').append(box);
  }
  const alert=el('div');
  alert.append(el('small','Проверить файлов'),el('b',format(report.problems)),el('small','Включая возможные дубли'));
  $('sourceStats').append(alert);
  $('sourceProblems').replaceChildren();
  $('incoming').replaceChildren();
  for(const item of report.rows)$(item.problem?'sourceProblems':'incoming').append(materialEntry(item));
  $('showSources').hidden=!$('incoming').childElementCount;
}
$('showSources').onclick=()=>{
  $('incoming').hidden=!$('incoming').hidden;
  $('showSources').setAttribute('aria-expanded',String(!$('incoming').hidden));
  $('showSources').textContent=$('incoming').hidden?'Показать сверенные файлы':'Скрыть сверенные файлы';
};

// Personal observations belong only to this browser tab. They never enter
// the student archive, analytical totals, downloadable file or GitHub.
const observations=new Map();
const workKey=w=>w.student+'/'+w.name;
function observation(w){
  const block=el('div',undefined,'observation');
  const label=el('b',evidenceLabel(w,observations.get(workKey(w))));
  block.append(label);
  if(!w.review&&!w.issue&&w.name>=operationsStart){
    const select=el('select');
    select.setAttribute('aria-label','Отметка преподавателя о сдаче');
    for(const [key,title] of [['','Нет сведений'],['received','Получено, ожидает проверки'],['absent','Подтверждаю невыполнение']])
      select.add(new Option(title,key));
    select.value=observations.get(workKey(w))||'';
    select.onchange=()=>{
      observations.set(workKey(w),select.value);
      label.textContent=evidenceLabel(w,select.value);
      renderQueue();
    };
    block.append(select,el('small','Личная отметка действует до перезагрузки страницы. В оценку не входит.'));
  }
  return block;
}
const actionLabels={grade:'Проверить работу',file:'Сверить файл',photo:'Уточнить снимок',
  complete:'Дополнить ревью',confirm:'Уточнить сдачу',follow:'Обсудить невыполнение'};
let expandedQueue=false;
$('actionKind').onchange=()=>{expandedQueue=false;renderQueue();};
$('queueMore').onclick=()=>{
  expandedQueue=!expandedQueue;
  renderQueue();
  if(!expandedQueue)$('attention').scrollIntoView({block:'center'});
  else $('queue').children[3]?.focus();
};
function renderQueue(){
  const rows=workQueue(works,w=>observations.get(workKey(w)));
  const choices=Object.entries(actionLabels).flatMap(([key,label])=>{
    const n=rows.filter(r=>r.action===key).length;
    return n?[[key,label+' · '+n]]:[];
  });
  options('actionKind','Все действия · '+rows.length,choices);
  $('actionKind').hidden=choices.length<2;
  const visible=rows.filter(r=>!$('actionKind').value||$('actionKind').value===r.action);
  $('queue').replaceChildren();
  $('queueSize').textContent=format(visible.length);
  for(const {w,key,detail,action,note} of visible.slice(0,expandedQueue?visible.length:3)){
    const info=[dateLabel(w.date),subjectName(w.subject)].filter(Boolean).join(' · ');
    const entry=line(w.display,info,actionLabels[action],()=>drill(key,'','',null,null,w));
    if(action!=='confirm')entry.firstChild.append(el('small',note?evidenceLabel(w,note):detail));
    if(action==='grade'||action==='file')entry.classList.add('urgent');
    $('queue').append(entry);
  }
  $('queueMore').hidden=visible.length<=3;
  $('queueMore').setAttribute('aria-expanded',String(expandedQueue));
  $('queueMore').textContent=expandedQueue?'Свернуть':'Показать ещё · '+Math.max(0,visible.length-3);
  if(!rows.length)$('queue').append(el('p','В выбранных занятиях нет замечаний.'));
}
function attention(student,subject,period,mode){
  const files=materials.filter(f=>(!student||f.student===student)&&
    (!subject||f.subject===subject)&&(!period||f.date?.startsWith(period)));
  controlView(files,mode);
  renderQueue();
  $('lessonData').hidden=!works.length;
  $('gettingStarted').hidden=!!works.length||mode!=='current';
  $('attention').hidden=mode==='archive'&&!works.length;
}
function changeWindow(mode){
  $('windowMode').value=mode;
  $('period').value='';
  clearSearch();
  render();
}
$('windowMode').onchange=()=>changeWindow($('windowMode').value);
$('openArchive').onclick=()=>changeWindow('archive');
function receive(payload){
  data=Array.isArray(payload)?payload:payload.works;
  hasSources=Array.isArray(payload.materials);
  materials=payload.materials??[];
  for(const work of data)if(work.review)observations.delete(workKey(work));
  clearSearch();
  populate();
}
function renderExternal(external,mode){
  $('external').hidden=mode==='archive';
  $('externalList').replaceChildren();
  $('externalStats').replaceChildren();
  const valid=external.filter(w=>!w.issue);
  $('externalCount').textContent='Работ · '+valid.length;
  $('externalHint').textContent=external.length?
    'Доля верных среди оценённых решений. Неизвестные и нечитаемые пункты в знаменатель не входят.':
    'По выбранным фильтрам внешних работ пока нет.';
  if(!external.length)return;
  for(const [title,group] of [['Внешние работы',valid],['Чек-листы',works],['Все источники',[...works,...valid]]]){
    const q=solutionQuality(group),box=el('div');
    box.append(el('small',title),el('b',pct(q.correct,q.assessed)),el('small','Верно · '+ratio(q.correct,q.assessed)),
      el('small','Частично · '+q.partial+' · неверно · '+q.incorrect));
    $('externalStats').append(box);
  }
  const types={exam:'Вариант',school:'Школьная работа',book:'Сборник',other:'Другая работа'};
  for(const w of external){
    if(w.issue){$('externalList').append(row(w.display+' · '+w.date,w.issue));continue;}
    const block=el('details'),head=el('summary'),q=solutionQuality([w]);
    head.append(el('b',w.display+' · '+w.date),el('small',subjectName(w.subject)+' · '+types[w.source]+' № '+w.ref),
      el('span','Проверено '+ratio(q.assessed,w.items.length)));
    block.append(head);
    for(const i of w.items){
      const entry=row(i.statement,statusNames[i.status]);
      if(i.answer)entry.append(el('small','Ответ · '+answers[i.answer]));
      if(i.attempts.length>1)entry.append(el('small',i.attempts.map((r,n)=>(n+1)+') '+statusNames[r.status]).join(' · ')));
      block.append(entry);
    }
    $('externalList').append(block);
  }
}
function render(){
  const mode=$('windowMode').value;
  const student=$('person').value,subject=$('subject').value,period=$('period').value;
  const selected=project(data.filter(w=>inWindow(w.name.slice(0,10),mode)&&(!student||w.student===student)&&(!subject||w.subject===subject)&&
    (!period||w.name.startsWith(period))),$('attempt').value==='last');
  works=selected.filter(w=>!w.external);
  const external=selected.filter(w=>w.external);
  renderExternal(external,mode);
  const current=data.find(w=>w.student===student);
  $('title').textContent=current?(current.display||student):student||'Домашняя работа';
  const range=[...new Set(works.map(w=>w.date))].sort();
  const dates=range.length>1?[range[0],range.at(-1)]:range;
  $('info').textContent=works.length?[
    current?'Чек-листы':'Учеников — '+new Set(works.map(w=>w.student)).size,
    dates.map(dateLabel).join(' — '),
    external.length?'Внешних работ — '+external.length:''
  ].filter(Boolean).join(' · '):external.length?'Внешних работ — '+external.length+' · откройте раздел «Внешние».':
    'По этим фильтрам чек-листов нет. Измените период или сбросьте фильтры.';
  attention(student,subject,period,mode);
  if(external.length)$('gettingStarted').hidden=true;
  $('emptyAnalysis').hidden=!!works.length;
  $('workspace').hidden=$('cards').hidden=!works.length;
  for(const tab of sections){
    const name=tab.dataset.page;
    tab.hidden=(name==='outside'&&$('external').hidden)||(name==='files'&&$('control').hidden);
    if(tab.hidden&&activePage===name)activePage='home';
  }
  showSection(activePage,false);
  const plans=nextLesson(works);
  indicators(summary(works));trend();profiles();planning(plans);activities();heatmap();records();
  studentProfile(student,external,plans);
}
function populate(){
  selectedPlan=null;
  const names=new Map([...materials.map(f=>[f.student,f.student]),...data.map(w=>[w.student,w.display||w.student])]);
  const duplicates=[...names.values()];
  options('person','Все ученики',[...names].map(([k,v])=>[k,duplicates.indexOf(v)===duplicates.lastIndexOf(v)?v:v+' · '+k]).sort((a,b)=>a[1].localeCompare(b[1],'ru')));
  options('subject','Все предметы',[...new Set([...data,...materials].map(w=>w.subject).filter(Boolean))].map(s=>[s,subjectName(s)]));
  options('period','Все месяцы',[...new Set([...data.map(w=>w.name.slice(0,7)),...materials.map(f=>f.date?.slice(0,7))])].filter(s=>/^\d{4}-\d\d$/.test(s)&&Number.isFinite(Date.parse(s+'-01'))).sort().reverse().map(s=>[s,month(s)]));
  const codes=new Set(data.flatMap(w=>w.items.flatMap((i,k)=>[i.cause,...(w.history||[]).map(h=>h[k].cause)]).filter(Boolean)));
  options('status','Все пункты',[...Object.entries(filters),...[...codes].map(k=>[k,causes[k]||k])]);
  render();
}
async function refresh(){
  $('refresh').disabled=true;
  try{
    const response=await fetch('/overview',{headers:{Authorization:'Bearer '+token}});
    if(!response.ok)throw Error();
    receive(await response.json());
  }catch{
    receive([]);$('info').textContent='Проверьте папку students и откройте полную ссылку из терминала.';
  }finally{$('refresh').disabled=false;}
}
$('refresh').onclick=refresh;
$('person').onchange=()=>{rosterOrigin='';$('find').value='';selectPerson($('person').value);};
for(const id of ['period','subject','attempt'])$(id).onchange=()=>{clearSearch();render();};
$('query').oninput=$('status').onchange=()=>records();
$('metric').onchange=trend;
$('clear').onclick=()=>drill();
$('more').onclick=()=>{limit+=20;records(false);};
$('reset').onclick=()=>{
  $('find').value='';
  $('order').selectedIndex=0;
  $('actionKind').value='';expandedQueue=false;
  for(const id of ['windowMode','period','person','subject','attempt','metric','topic','planKind'])$(id).selectedIndex=0;
  clearSearch();render();
};
if(globalThis.HAOS_SNAPSHOT){
  receive(globalThis.HAOS_SNAPSHOT.data);
  $('refresh').hidden=true;$('mode').textContent='Снимок · '+globalThis.HAOS_SNAPSHOT.date;
}else refresh();

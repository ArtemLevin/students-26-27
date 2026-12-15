// A worksheet is not a submission. Count observation coverage independently of
// quality and preserve the original denominator when a learner retries an item.
export function project(works,last=false,now=Date.now()){
  return works.map(w=>{
    const items=w.items.map((item,k)=>{
      const {status,answer,solution,cause,...task}=item;
      const initial={status,answer,solution,cause};
      const attempts=[initial,...(w.history??[]).map(rows=>rows[k])];
      // UNKNOWN may mean that this task was outside a partial resubmission.
      const current=attempts.findLast(x=>x.status!=='UNKNOWN')??initial;
      const observed=last?current:initial;
      return {...task,...observed,attempts,
        improved:!!initial.solution && initial.solution!=='correct' && current.solution==='correct',
        // Follow-up is based on current evidence even in the first-attempt view.
        overdue:!w.issue && item.required===true && Date.parse(item.dueAt)<now &&
          current.status==='NOT_PRESENTED'};
    });
    return {...w,items,date:w.name.slice(0,10),display:w.display||w.student};
  });
}
// The default denominator is always the tutor's checklists. Quality can
// include explicitly registered external evidence, never completion or debt.
export function summary(works){
  return metrics(works.filter(w=>!w.external));
}
export function solutionQuality(works){
  const {assessed,correct,partial,incorrect}=metrics(works.filter(w=>!w.external||!w.issue));
  return {assessed,correct,partial,incorrect};
}
function metrics(works){
  const all=works.flatMap(w=>w.items);
  const count=fn=>all.filter(fn).length;
  const known=count(x=>x.status!=='UNKNOWN'),absent=count(x=>x.status==='NOT_PRESENTED');
  return {works:works.length,reviewed:works.filter(w=>w.review).length,
    complete:works.filter(w=>w.items.length && w.items.every(x=>x.status!=='UNKNOWN')).length,
    n:all.length,known,presented:known-absent,absent,unreadable:count(x=>x.status==='UNREADABLE'),
    assessed:count(x=>x.solution),correct:count(x=>x.solution==='correct'),
    partial:count(x=>x.solution==='partial'),incorrect:count(x=>x.solution==='incorrect'),
    answer:count(x=>x.answer==='correct'),answers:count(x=>['correct','incorrect','missing'].includes(x.answer)),
    improved:count(x=>x.improved),deadlines:count(x=>x.required && Number.isFinite(Date.parse(x.dueAt))),
    overdue:count(x=>x.overdue),issues:works.filter(w=>w.issue).length};
}
export function grouped(works,key){
  const groups=new Map();
  for(const w of works){
    const value=key(w);
    if(!groups.has(value))groups.set(value,[]);
    groups.get(value).push(w);
  }
  return [...groups].map(([id,rows])=>({id,rows,...summary(rows)}));
}

// A repeated signal must occur in distinct checklists of the same student
// and subject. Multiple items of one worksheet do not constitute repetition.
export function repeated(works){
  const groups=new Map();
  for(const w of works)for(const item of w.items){
    if(!item.solution || item.solution==='correct')continue;
    const type=item.cause||item.status;
    const key=JSON.stringify([w.student,w.subject,type]);
    if(!groups.has(key))groups.set(key,{type,student:w.student,display:w.display,
      subject:w.subject,lessons:new Set(),count:0});
    const group=groups.get(key);
    group.lessons.add(w.name);
    group.count++;
  }
  return [...groups.values()].filter(g=>g.lessons.size>=2)
    .sort((a,b)=>b.lessons.size-a.lessons.size||b.count-a.count);
}

// A single, conservative label per prompt keeps totals additive. These labels
// describe the activity, never the cause of an error or the learner's level.
const mathActivities=[
  ['Финансовая математика','Анализировать платежи по кредиту',/кредит|займ/,/плат[её]ж|погаш|годовых|долг/],
  ['Финансовая математика','Рассчитывать доходность вклада',/вклад|депозит/,/годовых|процент|начисл|%/],
  ['Текстовые задачи','Рассчитывать концентрацию смеси',/раствор|сплав/,/процент|%|концентрац/],
  ['Текстовые задачи','Учитывать скорость течения',/лодк|катер|теплоход|плот /,/течени|рек[иеу]/],
  ['Текстовые задачи','Моделировать относительное движение',/навстречу|догон|в одном направлении|расстояние между ними/,/скорост|км|кмч|\\km/],
  ['Делимость','Находить остаток от деления',/найдите остаток|какой остаток/],
  ['Делимость','Считать делители числа',/сколько .*делител|количество .*делител/],
  ['Статистика','Работать со средним арифметическим',/средне[ег].*арифметическ/],
  ['Дроби','Находить число по его части',/найдите число,? если/,/этого числа|которого/],
  ['Выражения','Вычислять выражения с корнями',/найдите значение|вычислите/,/\\sqrt/],
  ['Выражения','Вычислять выражения со степенями',/найдите значение|вычислите/,/\^\{?-?\d/],
  ['Вероятность','Находить вероятность события',/найдите вероятность|какова вероятность|вычислите вероятность|с какой вероятностью/],
  ['Проценты','Восстанавливать исходную величину',/первоначальн|исходн.*цен|до скидки/,/процент|%/],
  ['Проценты','Определять долю в процентах',/сколько процент|какой процент|какую часть в процент/],
  ['Проценты','Рассчитывать изменение величины',/скидк|подорожал|подешевел|увеличили на|уменьшили на/,/процент|%/],
  ['Отношения','Проверять пропорцию',/проверьте|является ли|верна ли/,/пропорци/],
  ['Отношения','Находить неизвестный член пропорции',/решите пропорци|неизвестн.*член.*пропорци/],
  ['Текстовые задачи','Рассчитывать совместную работу',/вместе|совместно/,/насос|производительност|рабочи|деталей|выполн.*работ/],
  ['Стереометрия','Доказывать свойства прямых и плоскостей',/докажите|обоснуйте/,/плоскост|скрещивающ/],
  ['Окружность','Доказывать свойства вписанных фигур',/докажите/,/вписан.*окружност|вписанн.*угольник/],
  ['Окружность','Вычислять элементы фигуры',/найдите|вычислите/,/окружност|дуга |хорд/],
  ['Треугольники','Доказывать равенство или подобие',/докажите/,/треугольник.*(равны|подобны)|(равенство|подобие).*треугольник/],
  ['Производная','Находить производную функции',/найдите производн|вычислите производн|продифференцируйте/],
  ['Функции','Строить график',/постройте график|изобразите график/],
  ['Выражения','Определять область допустимых значений',/найдите одз|укажите одз|определите одз|найдите область допустим/],
  ['Выражения','Раскрывать скобки',/раскройте скобк/],
  ['Выражения','Разлагать на множители',/разложите .*на множител|вынесите .*за скобк/],
  ['Выражения','Упрощать выражения',/упростите|приведите подобн/],
  ['Неравенства','Решать неравенства',/решите (?:систему )?(?:[а-я]+ )?неравенств/],
  ['Уравнения','Решать системы уравнений',/решите систему.*уравн/],
  ['Уравнения','Находить корни уравнения',/решите (?:[а-я]+ )?уравн|найдите (?:все )?(?:корень|корни|решения) уравн/],
  ['Дроби','Сокращать дроби',/сократите дроб/],
  ['Дроби','Выполнять действия с дробями',/вычислите|выполните действ/,/\\[dt]?frac\s*\{?\d/,/^[^a-z]*(?:\\[dt]?frac|\\left|\\\()/],
  ['Модуль','Раскрывать модуль',/раскройте модул|раскройте знак модул/],
  ['Функции','Записывать функцию по частям',/кусочн|по промежуткам/,/функци|y\s*=/],
  ['Функции','Находить значения функции по таблице или формуле',/заполните таблиц|найдите значени[ея] функции/,/функци|y\s*=/],
  ['Уравнения','Проверять корень подстановкой',/корнем уравнения|проверьте.*корень уравнения/],
  ['Уравнения','Решать системы уравнений',/решите систему методом (?:подстановки|сложения)/],
  ['Многочлены','Применять формулы сокращённого умножения',/квадрата двучлена|разности квадратов|формул.*сокращ[её]нного умножения/],
  ['Комбинаторика','Подсчитывать варианты',/сколько (?:различных |способами|способов|существует различных )/,/чисел|составить|выбрать|расставить|расположить/],
  ['Статистика','Находить математическое ожидание',/найдите математическое ожидание|вычислите математическое ожидание/],
  ['Статистика','Находить медиану',/найдите медиану (?:ряда|выборки|набора)|медиану и (?:моду|размах)/],
  ['Статистика','Упорядочивать числа',/расположите .*?(?:неубывани|убывани|возрастани)/],
  ['Дроби','Переводить дроби из одной формы в другую',/переведите|представьте|запишите/,/в (?:виде )?(?:обыкновенн|десятичн).*дроб/],
  ['Стереометрия','Находить объём тела',/найдите (?:его |е[её] )?объ[её]м|вычислите объ[её]м/,/цилиндр|конус|шар[аоу ]|куб[аоу ]|параллелепипед|призм|пирамид/],
  ['Стереометрия','Вычислять площадь поверхности',/найдите (?:его |её |ее )?площадь (?:полной |боковой )?поверхности|вычислите площадь (?:полной |боковой )?поверхности/],
  ['Треугольники','Находить углы треугольника',/треугольник/,/найдите (?:величину )?(?:угол|углы|[\\$( ]*angle)/],
  ['Планиметрия','Вычислять площади фигур',/найдите площадь (?!.*поверхности)|вычислите площадь (?!.*поверхности)/,/ромб|квадрат[а ]|трапеци|треугольник|прямоугольник|параллелограмм/],
  ['Текстовые задачи','Рассчитывать скорость наполнения ёмкости',/труб|насос/,/бассейн|резервуар|[её]мкост|бак[а ]/],
  ['Текстовые задачи','Связывать расстояние, скорость и время',/скорост/,/автомобил|автобус|поезд[ау ]|пешеход|велосипедист|грузовик/,/км|\\km|час/],
  ['Вычисления','Соблюдать порядок действий',/^вычислите\s*:?\s*[\\($[]*\s*[-(\d]/,/\d\s*[:+*-]|\\cdot/,/^вычислите(?:[^a-zа-я=]|cdot|div|times|left|right)+$/],
  ['Неравенства','Решать неравенства',/^[^а-я]+$/, /[<>]|\\(?:ge|le)(?:q)?(?![a-z])/,/(?<![a-z])x(?![a-z])/,/^(?!.*[yz])/],
  ['Уравнения','Находить корни уравнения',/^[^а-я=<>]+=[^а-я=<>]+$/, /(?<![a-z])x(?![a-z])/,/^(?!.*(?:[yz]|\\(?:ge|le)q?\b|begin|iff|rightarrow|approx|neq|pmatrix))/],
];
export function activity(subject,item){
  if(subject!=='math'||item.stream!=='exercise')return null;
  const text=(item.statement??'').toLowerCase().replaceAll('ё','е').replace(/\s+/g,' ');
  const rule=mathActivities.find(([,,...patterns])=>patterns.every(p=>p.test(text)));
  return rule?{topic:rule[0],skill:rule[1]}:null;
}
export function activityGroups(works){
  const groups=new Map();
  let total=0,labeled=0;
  for(const w of works){
    if(w.subject!=='math')continue;
    for(const i of w.items){
      if(i.stream!=='exercise')continue;
      total++;
      const label=activity(w.subject,i);
      if(!label)continue;
      labeled++;
      const {skill}=label;
      if(!groups.has(skill))groups.set(skill,{...label,n:0,assessed:0,partial:0,incorrect:0,lessons:new Set()});
      const g=groups.get(skill);
      g.n++;
      if(!i.solution)continue;
      g.assessed++;
      g.lessons.add(JSON.stringify([w.student,w.name]));
      if(i.solution==='partial')g.partial++;
      if(i.solution==='incorrect')g.incorrect++;
    }
  }
  return {total,labeled,groups:[...groups.values()].sort((a,b)=>b.assessed-a.assessed||b.n-a.n)};
}

// Competency IDs are local to the student's catalog, even in a combined view.
export function competencyGroups(works){
  const groups=new Map();
  for(const w of works)for(const i of w.items){
    if(!i.competency)continue;
    const {id,title}=i.competency;
    const key=JSON.stringify([w.student,id]);
    if(!groups.has(key))groups.set(key,{student:w.student,display:w.display,id,title,
      n:0,assessed:0,correct:0,partial:0,incorrect:0,lessons:new Set()});
    const g=groups.get(key);
    g.n++;
    g.lessons.add(w.name);
    if(['correct','partial','incorrect'].includes(i.solution)){
      g.assessed++;
      g[i.solution]++;
    }
  }
  return [...groups.values()].sort((a,b)=>b.assessed-a.assessed||b.n-a.n||a.title.localeCompare(b.title,'ru'));
}

// These categories partition worksheets, not submissions. Missing evidence is
// independent of whether the learner sent a solution or a retry.
export function reviewState(w){
  if(w.issue)return 'issue';
  if(!w.review)return 'noReview';
  const known=w.items.filter(i=>i.status!=='UNKNOWN').length;
  return !known?'emptyReview':known<w.items.length?'partialReview':'fullReview';
}
export function reviewAudit(works){
  const totals={issue:0,noReview:0,emptyReview:0,partialReview:0,fullReview:0,gaps:0};
  for(const w of works){
    if(w.external)continue;
    const state=reviewState(w);
    totals[state]++;
    if(state==='partialReview'||state==='emptyReview')totals.gaps+=w.items.filter(i=>i.status==='UNKNOWN').length;
  }
  return totals;
}

export const operationsStart='2026-12-13';
export function inWindow(date,mode){
  return mode==='all'||(mode==='archive'?date<operationsStart:date>=operationsStart);
}
export function concerns(works){
  const rows=[];
  for(const w of works){
    if(w.external)continue;
    const state=reviewState(w);
    const unknown=w.items.filter(i=>i.status==='UNKNOWN').length;
    const unreadable=w.items.filter(i=>i.status==='UNREADABLE').length;
    if(state==='issue')rows.push({w,key:'issue',detail:w.issue,rank:0});
    else if(state==='noReview')rows.push({w,key:state,detail:'Проверить, поступила ли работа и загружено ли ревью',rank:4});
    else{
      if(unknown)rows.push({w,key:state,detail:'Уточнить статусы · '+unknown+' из '+w.items.length,rank:2});
      if(unreadable)rows.push({w,key:'UNREADABLE',detail:'Запросить более чёткий снимок · пунктов '+unreadable,rank:1});
    }
  }
  return rows.sort((a,b)=>a.rank-b.rank||b.w.name.localeCompare(a.w.name));
}

// A file is evidence of a source, not a verdict about the student. TeX/PDF
// pairs have already been merged by the importers before this stage.
export function operationalDay(date,now=Date.now()){
  return date>=operationsStart&&date<=new Date(now+10800000).toISOString().slice(0,10);
}
export function sourceControl(materials,now=Date.now()){
  const counts=()=>({total:0,linked:0,manual:0,registered:0});
  const totals={review:counts(),checklist:counts()};
  const targets=new Map(),paths=new Set(),rows=[];
  for(const file of materials){
    if(paths.has(file.path)||(file.date&&!operationalDay(file.date,now)))continue;
    paths.add(file.path);
    const bucket=Object.hasOwn(totals,file.kind)&&totals[file.kind];
    const verified=file.state==='linked'||file.state==='manual';
    if(bucket){
      bucket.total++;
      if(verified){bucket[file.state]++;bucket.registered++;}
    }
    const row={file,duplicate:false,problem:!verified};
    rows.push(row);
    // A legacy locator may refer to a fragment. Do not equate it with a
    // complete structured attempt or deduce a target from the date alone.
    if(!bucket||!file.lesson||file.state==='manual')continue;
    const target=JSON.stringify([file.student,file.kind,file.lesson,file.attempt??1]);
    const prior=targets.get(target);
    if(prior)prior.duplicate=prior.problem=row.duplicate=row.problem=true;
    targets.set(target,row);
  }
  return {...totals,rows,problems:rows.filter(r=>r.problem).length};
}

export function evidenceLabel(work,note){
  if(work.issue)return 'Ошибка регистрации';
  if(!work.review){
    if(note==='received')return 'Получено · ожидает проверки';
    if(note==='absent')return 'Не выполнено · подтверждено преподавателем';
    return 'Задание выдано · сведений о сдаче нет';
  }
  const {assessed,partial,incorrect,n}=summary([work]);
  const progress=!assessed?'Нет проверенных решений':assessed<n?'Проверено частично':'Проверено полностью';
  return progress+(partial||incorrect?' · есть ошибки':'');
}

// Compare immutable input IDs only. A commit to the dashboard or an unrelated
// website must not mark the offline copy stale.
export function inputIdentity(snapshot){
  return JSON.stringify([Object.entries(snapshot.versions).sort(),
    snapshot.materials.map(f=>[f.path,f.sha]).sort()]);
}

// Compare only fully assessed dates within one subject. Selective archive
// reviews and independent external papers cannot support this comparison.
export function recentChange(rows){
  const current=rows.filter(w=>!w.external&&w.date>=operationsStart);
  const subjects=new Set(current.map(w=>w.subject));
  if(subjects.size!==1||!current[0].subject)return null;
  const dates=grouped(current,w=>w.date)
    .filter(g=>g.n&&g.assessed===g.n&&g.rows.every(w=>w.review&&!w.issue&&w.items.length))
    .sort((a,b)=>b.id.localeCompare(a.id));
  if(dates.length<2)return null;
  const [last,prior]=dates;
  const delta=100*(last.correct*prior.n-prior.correct*last.n)/(last.n*prior.n);
  return {last,prior,delta};
}

// A teacher's temporary note can change the next action, never a grade.
export function workQueue(rows,noteFor){
  return concerns(rows).map(row=>{
    const note=row.key==='noReview'?noteFor(row.w):'';
    const action=note==='received'?'grade':note==='absent'?'follow':
      row.key==='issue'?'file':row.key==='UNREADABLE'?'photo':
      row.key==='noReview'?'confirm':'complete';
    return {...row,note,action};
  }).sort((a,b)=>{
    const rank={grade:0,file:1,photo:2,complete:3,confirm:4,follow:5};
    return rank[a.action]-rank[b.action]||b.w.date.localeCompare(a.w.date);
  });
}

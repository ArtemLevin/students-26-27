import {subjectName} from './aggregate.mjs';
const token=location.hash.slice(1);
history.replaceState(null,'','/');
const $=id=>document.getElementById(id);
const labels={UNKNOWN:'Нет сведений',NOT_PRESENTED:'Не предъявлено',UNREADABLE:'Неразборчиво',
  CORRECT:'Верно',CORRECT_WITH_MINOR_NOTATION:'Верно с замечанием к записи',
  INCORRECT:'Неверно',INCOMPLETE:'Не завершено',MISSING_REQUIRED_ELEMENT:'Пропущен обязательный элемент',
  PARTIALLY_CORRECT:'Частично верно',CORRECT_ANSWER_WRONG_REASONING:'Ответ верный, в решении ошибка'};
const answers={correct:'верный',incorrect:'неверный',missing:'отсутствует',unknown:'нет сведений',not_applicable:'не требуется'};
const element=(tag,text)=>{
  const e=document.createElement(tag);
  if(text!==undefined) e.textContent=text;
  return e;
};
let data=[];
function render(){
  const q=$('query').value.toLowerCase().trim();
  const works=data.filter(w=>(!$('person').value || w.student===$('person').value) &&
    [w.name,w.student,subjectName(w.subject)??'',...w.items.flatMap(i=>[i.statement,i.practiceDate??''])].some(s=>s.toLowerCase().includes(q)));
  const items=works.flatMap(w=>w.items);
  const assessed=items.filter(i=>i.solution);
  const unknown=items.filter(i=>i.status==='UNKNOWN').length;
  const absent=items.filter(i=>i.status==='NOT_PRESENTED').length;
  const presented=items.length-unknown-absent;
  $('cards').replaceChildren();
  for(const [title,value,detail] of [
    ['В чек-листах',items.length,'включая подпункты и формулы'],
    ['Предъявлено',presented,'неразборчиво — '+(presented-assessed.length)],
    ['Верные решения',assessed.length?assessed.filter(i=>i.solution==='correct').length+' из '+assessed.length:'—','среди оценённых решений'],
    ['Нет сведений',unknown,'явно не предъявлено — '+absent]
  ]){
    const card=element('article');
    card.append(title,element('b',value),element('small',detail));
    $('cards').append(card);
  }
  $('info').textContent=works.length?
    'Папок — '+works.length+' · с ревью — '+works.filter(w=>w.review).length+' · требуют внимания — '+works.filter(w=>w.issue).length:
    data.length?'Нет подходящих работ.':'Сохраните checklist-input.json в students/<ученик>/homework/<дата занятия>/ и обновите страницу кнопкой выше.';
  $('list').replaceChildren();
  for(const w of works){
    const details=element('details'),head=element('summary');
    head.append(element('b',w.student+' · '+w.name),element('small',subjectName(w.subject)??''),
      element(w.issue?'aside':'span',w.issue || (w.review?'Сведений — '+w.items.filter(i=>i.status!=='UNKNOWN').length+' из '+w.items.length:'Без ревью')));
    const list=element('ul');
    for(const [index,i] of w.items.entries()){
      const li=element('li');
      li.append(element('small',[(i.practiceDate??''),i.stream==='exercise'?'Задача':'Формула',i.number+(i.part?'.'+i.part:'')].join(' ')),
        element('p',i.statement),element('em',labels[i.status]+(i.answer?' · ответ '+answers[i.answer]:'')));
      for(const [k,attempt] of (w.history??[]).entries()){
        const result=attempt[index];
        li.append(element('p','Попытка '+(k+2)+' · '+labels[result.status]+(result.answer?' · ответ '+answers[result.answer]:'')));
      }
      list.append(li);
    }
    details.append(head,list);
    $('list').append(details);
  }
}
async function refresh(){
  $('refresh').disabled=true;
  try{
    const response=await fetch('/overview',{headers:{Authorization:'Bearer '+token}});
    if(!response.ok) throw Error();
    data=await response.json();
    const student=$('person').value;
    const students=[...new Set(data.map(w=>w.student))].sort();
    $('person').replaceChildren(new Option('Все ученики',''),...students.map(s=>new Option(s,s)));
    if(students.includes(student)) $('person').value=student;
    render();
  }catch{
    data=[];
    render();
    $('info').textContent='Проверьте папку students и откройте полную ссылку из терминала.';
  }finally{$('refresh').disabled=false;}
}
$('refresh').onclick=refresh;
$('person').onchange=render;
$('query').oninput=render;
refresh();

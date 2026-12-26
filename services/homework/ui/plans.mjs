import {activity} from './analytics.mjs';

// Each prompt contributes its latest graded solution. An absent, unreadable or
// omitted retry gives no new mathematical evidence. Keep the actual item for drill-down.
export function nextLesson(works){
  const groups=new Map();
  for(const w of works){
    if(w.issue)continue;
    for(const item of w.items){
      const graded=item.attempts.filter(r=>['partial','incorrect','correct'].includes(r.solution));
      if(!graded.length)continue;
      const last=graded.at(-1),correct=last.solution==='correct';
      const fixed=correct && graded.some(r=>r.solution!=='correct');
      const label=activity(w.subject,item);
      // A generic status (e.g. INCORRECT) cannot identify a shared skill.
      const key=JSON.stringify([w.student,w.subject,label?.skill??null,label?null:w.name]);
      if(!groups.has(key))groups.set(key,{student:w.student,display:w.display,subject:w.subject,
        skill:label?.skill,topic:label?.topic,rows:[]});
      groups.get(key).rows.push({item,date:w.date,correct,fixed,reasoning:last.status==='CORRECT_ANSWER_WRONG_REASONING',solution:last.solution});
    }
  }
  const plans=[];
  for(const {rows,...group} of groups.values()){
    const add=(kind,evidence)=>{
      const dates=new Set(evidence.map(r=>r.date));
      const problems=evidence.filter(r=>!r.correct);
      plans.push({...group,kind,dates:dates.size,last:[...dates].sort().at(-1),
        difficultyDates:new Set(problems.map(r=>r.date)).size,
        reasoning:problems.some(r=>r.reasoning),
        partial:problems.filter(r=>r.solution==='partial').length,
        incorrect:problems.filter(r=>r.solution==='incorrect').length,
        items:new Set(evidence.map(r=>r.item))});
    };
    const fixes=rows.filter(r=>r.fixed);
    if(fixes.length)add('fixed',fixes);
    const problems=rows.filter(r=>!r.correct);
    if(!problems.length)continue;
    if(!group.skill){add('inspect',problems);continue;}
    // A later date with only correct assessed work interrupts the run.
    // Success on a different prompt is never counted as a corrected submission.
    const problemDates=new Set(problems.map(r=>r.date));
    const clean=rows.map(r=>r.date).filter(d=>!problemDates.has(d)).sort().at(-1);
    const latestProblem=[...problemDates].sort().at(-1);
    if(clean && clean>latestProblem){
      add('check',rows.filter(r=>r.date>=latestProblem));
      continue;
    }
    const recent=rows.filter(r=>!clean||r.date>clean);
    const dates=new Set(recent.filter(r=>!r.correct).map(r=>r.date));
    add(dates.size>=2?'repeat':'single',recent);
  }
  const order=['repeat','single','inspect','check','fixed'];
  return plans.sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind)||
    b.last.localeCompare(a.last)||b.difficultyDates-a.difficultyDates||a.display.localeCompare(b.display,'ru'));
}

const prompts={
  'Вероятность':'Попросите перечислить исходы и объяснить выбор знаменателя или правила умножения.',
  'Финансовая математика':'Составьте таблицу за два периода. Попросите объяснить порядок начислений и платежей.',
  'Текстовые задачи':'Предложите подписать величины и единицы, затем составить уравнение и проверить смысл ответа.',
  'Уравнения':'Попросите проверить допустимость корней и выполнить подстановку в исходное уравнение.',
  'Неравенства':'Попросите проверить знак на каждом промежутке и объяснить включение границ.',
  'Выражения':'Попросите записывать по одному преобразованию в строке и проверить равенство на числовом примере.',
  'Проценты':'Сначала спросите, какая величина принята за 100 %. Затем измените исходные числа.',
  'Дроби':'Предложите оценить величину результата до вычислений и затем сверить ответ с оценкой.',
  'Стереометрия':'Попросите отделить данные от выводов и обосновать каждый переход на чертеже.',
  'Окружность':'Предложите отметить данные на чертеже и назвать теорему для ключевого перехода.'
};
export function lessonAction(g){
  if(g.kind==='fixed')return 'Попросите объяснить исправленный шаг и через одно занятие дайте похожую задачу.';
  if(g.kind==='check')return 'Позже есть верное решение. Проверьте перенос навыка на новой задаче без подсказок.';
  if(g.kind==='inspect')return 'Навык не определён. Откройте работу и попросите ученика найти первый шаг, требующий исправления.';
  const start=g.kind==='repeat'?'Сопоставьте решения из двух работ. ':'Дайте одну проверочную задачу. ';
  if(g.reasoning)return start+'Есть верный ответ с ошибкой в решении. Попросите обосновать спорный переход, закрыв ответ.';
  return start+(prompts[g.topic]??'Попросите объяснить ключевой шаг и проверить результат другим способом.');
}

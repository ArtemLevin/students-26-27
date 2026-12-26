import {lstatSync} from 'node:fs';
import {join} from 'node:path';
import {activity} from './ui/analytics.mjs';

// Match an activity to an outcome explicitly recorded in this learner's lesson.
// Do not infer the chosen method, mastery or error cause from a shared date.
const matches=new Map([
  ['Анализировать платежи по кредиту',/^кредиты$|^задачи на кредиты$/i],
  ['Рассчитывать доходность вклада',/^вклады$|^задачи на вклады$/i],
  ['Рассчитывать концентрацию смеси',/^смеси и сплавы$|^проценты, сплавы и смеси: составление уравнения$/i],
  ['Рассчитывать совместную работу',/^совместная работа$|^задачи на совместную работу$/i],
  ['Рассчитывать скорость наполнения ёмкости',/^трубы и резервуары$/i],
  ['Моделировать относительное движение',/^движение по прямой: составление уравнения$|^задачи на движение$/i],
  ['Связывать расстояние, скорость и время',/^движение по прямой: составление уравнения$|^задачи на движение$/i],
  ['Учитывать скорость течения',/^движение по воде: составление уравнения$|^движение по воде$/i],
  ['Находить остаток от деления',/^остатки$|остаток от деления/i],
  ['Считать делители числа',/количество делителей|число делителей/i],
  ['Работать со средним арифметическим',/средне[ег].*арифметическ/i],
  ['Проверять пропорцию',/^основное свойство пропорции$/i],
  ['Находить неизвестный член пропорции',/неизвестн.*член.*пропорци/i],
  ['Определять долю в процентах',/отношения величин в процентах|процентное отношение/i],
  ['Рассчитывать изменение величины',/^задачи на проценты$|увеличение и уменьшение на несколько процентов/i],
  ['Восстанавливать исходную величину',/^задачи на проценты$|числ[ао] по его процент/i],
  ['Сокращать дроби',/^сокращение дробей$|^сокращать дроби$/i],
  ['Упрощать выражения',/^упрощать выражение в несколько действий$|^алгебраические выражения: тождественное преобразование$/i],
  ['Раскрывать скобки',/^раскры(тие|вать) скоб/i],
  ['Вычислять выражения со степенями',/^действия со степенями$/i],
  ['Решать неравенства',/^неравенства: решение$/i],
  ['Решать системы уравнений',/^система двух уравнений$/i],
  ['Находить производную функции',/^правила дифференцирования$/i],
  ['Вычислять площадь поверхности',/^площадь полной и боковой поверхности$/i],
  ['Находить вероятность события',/^классическое определение вероятности$|^вероятность события$/i],
  ['Соблюдать порядок действий',/^порядок (?:арифметических )?действий$/i]
]);

export function lessonIndex(studentPath,student,read){
  try{
    const site=join(studentPath,'site'),data=join(site,'data'),lessons=join(data,'lessons');
    if(![site,data,lessons].every(dir=>lstatSync(dir).isDirectory()))return;
    const catalog=read(join(data,'competency-catalog.json'));
    if(catalog.studentId!==student||catalog.version!==1)return;
    const titles=new Map();
    for(const group of catalog.groups)for(const {id,title} of group.items){
      if(typeof id!=='string'||!id||titles.has(id)||typeof title!=='string'||!title.trim())return;
      titles.set(id,title.trim());
    }
    return work=>{
      if(work.subject!=='math'||!/^\d{4}-\d\d-\d\d$/.test(work.name))return;
      try{
        const lesson=read(join(lessons,work.name+'.lesson.json'));
        if(lesson.version!==1||lesson.date!==work.name||lesson.studentId!==student)return;
        const ids=new Set(lesson.outcomes.filter(o=>['touched','practiced','assessed'].includes(o.relation))
          .map(o=>o.competencyId).filter(id=>titles.has(id)));
        for(const item of work.items){
          const pattern=matches.get(activity(work.subject,item)?.skill);
          if(!pattern)continue;
          const found=[...ids].filter(id=>pattern.test(titles.get(id)));
          if(found.length===1)item.competency={id:found[0],title:titles.get(found[0])};
        }
      }catch{/* A missing lesson must not suppress homework. */}
    };
  }catch{/* The standalone archive can omit the entire site. */}
}

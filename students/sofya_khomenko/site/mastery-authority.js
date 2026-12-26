(()=>{"use strict";
    const data=window.OGE_COMPETENCY_DATA;if(!data||!Array.isArray(data.groups))return;
    const batches=[
      {date:"08.09.26",href:"08.09.26.html",evidence:"Тема встречалась на занятии 08.09.26: дроби, числовая прямая и сравнение чисел.",titles:new Set([
        "Действия с положительными и отрицательными числами","Сложение и вычитание обыкновенных дробей","Умножение и деление обыкновенных дробей","Действия с десятичными дробями","Квадратные корни в вычислениях","Вычисления с модулем числа","Рациональный выбор способа вычисления","Сравнить обыкновенные дроби","Сравнить десятичные дроби","Сравнить отрицательные числа","Оценить квадратный корень между целыми","Сравнить число и квадратный корень","Использовать модуль как расстояние до нуля","Определить промежуток, которому принадлежит число","Прочитать координаты отмеченных точек","Расположить числа в порядке возрастания","Оценить значение выражения без точного вычисления","Подставить числовое значение переменной"
      ])},
      {date:"15.09.26",href:"15.09.26.html",evidence:"Тема встречалась на занятии 15.09.26: тригонометрия прямоугольного треугольника, Пифагор и базовые алгебраические преобразования.",titles:new Set([
        "Вынести общий множитель","Применить квадрат разности","Применить разность квадратов","Сократить алгебраическую дробь","Найти область допустимых значений дроби","Решить уравнение вида произведение равно нулю","Решить квадратное уравнение по дискриминанту","Решить неполное квадратное уравнение","Распознавать равнобедренный треугольник и его свойства","Применить теорему Пифагора","Использовать синус острого угла","Использовать косинус острого угла","Использовать тангенс острого угла"
      ])},
      {date:"22.09.26",href:"22.09.26.html",evidence:"Тема встречалась на занятии 22.09.26: квадратные и рациональные уравнения, системы, линейные и квадратные неравенства, формулы и метод интервалов.",titles:new Set([
        "Вынести общий множитель","Применить квадрат разности","Применить разность квадратов","Сократить алгебраическую дробь","Найти область допустимых значений дроби",
        "Решить уравнение вида произведение равно нулю","Привести квадратное уравнение к стандартному виду","Решить квадратное уравнение по дискриминанту","Решить неполное квадратное уравнение","Решить рациональное уравнение","Установить ОДЗ рационального уравнения","Проверить посторонние или недопустимые корни",
        "Подставить значения в алгебраическую формулу","Выразить неизвестную величину из формулы",
        "Решить линейное неравенство","Изменить знак неравенства при делении на отрицательное","Изобразить решение линейного неравенства на прямой","Записать ответ линейного неравенства промежутком","Решить систему двух линейных неравенств","Найти пересечение промежутков","Найти граничные точки квадратного неравенства","Решить квадратное неравенство методом интервалов","Определить знаки на интервалах","Учесть включение и исключение корней",
        "Решить систему двух уравнений подстановкой","Решить квадратное неравенство с пояснением"
      ])},
      {date:"29.09.26",href:"29.09.26.html",evidence:"Тема отрабатывалась на занятии 29.09.26: маркировка автомобильных шин, перевод единиц, расчёт диаметра, проценты, длина окружности и повторение метода интервалов.",titles:new Set([
        "Работать со схемой шин и маркировкой","Читать размеры автомобильной шины","Использовать диаметр и радиус в прикладной схеме",
        "Подставить данные в данную формулу","Вычислить процент изменения","Использовать формулу длины окружности","Перевести единицы перед подстановкой","Соблюсти порядок действий в многошаговом расчёте",
        "Работать с формулой процента и доли","Преобразовать единицы измерения","Выполнить вычисление с округлением",
        "Найти граничные точки квадратного неравенства","Решить квадратное неравенство методом интервалов","Определить знаки на интервалах","Учесть включение и исключение корней","Решить квадратное неравенство с пояснением"
      ])}
    ];
    let currentMatched=0;
    data.groups.forEach(group=>group.items.forEach(item=>batches.forEach(batch=>{
      if(!batch.titles.has(item.title))return;
      item.level=Math.max(Number(item.level)||0,2);item.href=batch.href;
      const history=Array.isArray(item.evidence)?item.evidence:[];if(!history.includes(batch.evidence))history.push(batch.evidence);item.evidence=history;
      if(batch.date==="29.09.26")currentMatched+=1;
    })));
    currentMatched=0;
    const evidenceOnly={
      date:"06.10.26",
      href:"06.10.26.html",
      evidence:"Тема отрабатывалась на занятии 06.10.26: теорема Пифагора в прикладной схеме, оценка квадратного корня, уклон в процентах, площади террас, процентное изменение, округление, перевод единиц и многошаговый расчёт.",
      ids:new Set(["oge_03_08","oge_07_05","oge_15_07","oge_17_11","oge_04_03","oge_12_05","oge_04_12","oge_12_11","oge_12_13"])
    };
    data.groups.forEach(group=>group.items.forEach(item=>{
      if(!evidenceOnly.ids.has(item.id))return;
      item.href=evidenceOnly.href;
      const history=Array.isArray(item.evidence)?item.evidence:[];
      if(!history.includes(evidenceOnly.evidence))history.push(evidenceOnly.evidence);
      item.evidence=history;
      currentMatched+=1;
    }));
    currentMatched=0;
    const october13={
      date:"13.10.26",href:"13.10.26.html",
      evidence:"Тема отрабатывалась на занятии 13.10.26: группировка многочленов, вынесение общих множителей, использование формул сокращённого умножения, разность квадратов, нулевое произведение и сумма квадратов.",
      ids:new Set(["oge_08_03","oge_08_04","oge_08_05","oge_08_06","oge_08_07","oge_08_08","oge_09_05"])
    };
    data.groups.forEach(group=>group.items.forEach(item=>{
      if(!october13.ids.has(item.id))return;
      item.href=october13.href;
      const history=Array.isArray(item.evidence)?item.evidence:[];
      if(!history.includes(october13.evidence))history.push(october13.evidence);
      item.evidence=history;
      currentMatched+=1;
    }));
    currentMatched=0;
    const october20={
      date:"20.10.26",href:"20.10.26.html",
      evidence:"Замена переменной, ограничение для t, ОДЗ радикалов и алгебраических дробей, общий знаменатель и отбор допустимых корней; занятие 20.10.26.",
      ids:new Set(["oge_08_11","oge_09_07","oge_09_08","oge_08_10","oge_09_10","oge_09_11","oge_09_12"])
    };
    data.groups.forEach(group=>group.items.forEach(item=>{
      if(!october20.ids.has(item.id))return;
      item.href=october20.href;
      const history=Array.isArray(item.evidence)?item.evidence:[];
      if(!history.includes(october20.evidence))history.push(october20.evidence);
      item.evidence=history;
      currentMatched+=1;
    }));
    currentMatched=0;
    // Lesson evidence overlay only: no automatic mastery-level changes.
    const november10={
      date:"10.11.26",
      evidence:"На занятии 10.11.26: метод интервалов, расположение корней на прямой, пробная точка, чередование знаков, границы ответа и случаи без действительных корней.",
      anchors:new Map([
        ["oge_13_07","quadratic"],
        ["oge_13_08","algorithm"],
        ["oge_13_09","products"],
        ["oge_13_03","idea"],
        ["oge_13_10","errors"],
        ["oge_20_11","no-roots"]
      ])
    };
    data.groups.forEach(group=>group.items.forEach(item=>{
      const anchor=november10.anchors.get(item.id);
      if(!anchor)return;
      item.href="10.11.26.html#"+anchor;
      const history=Array.isArray(item.evidence)?item.evidence:[];
      if(!history.includes(november10.evidence))history.push(november10.evidence);
      item.evidence=history;
      currentMatched+=1;
    }));

    currentMatched=0;
    const december06=new Map([["oge_12_03","foundation"],["oge_21_01","algorithm"],["oge_21_02","simultaneous"],["oge_21_12","location"],["oge_21_13","difference"],["oge_21_14","errors"]]);
    data.groups.forEach(group=>group.items.forEach(item=>{const anchor=december06.get(item.id);if(!anchor)return;item.href="06.12.26.html#"+anchor;const evidence="Занятие 06.12.26: таблица скорость–время–путь, встречное движение, место встречи и задержка старта; без оценки самостоятельного освоения.";const history=Array.isArray(item.evidence)?item.evidence:[];if(!history.includes(evidence))history.push(evidence);item.evidence=history;currentMatched+=1;}));
    const counter=document.getElementById("confirmedThisLesson");if(counter)counter.textContent=currentMatched;
  })();

(() => {
  'use strict';
  const data=window.OGE_COMPETENCY_DATA;
  if(!data||!Array.isArray(data.groups)){
    throw new Error('Sofya Khomenko mastery authority requires loaded competency catalog');
  }
  const levels={};
  for(const group of data.groups){
    if(!group||!Array.isArray(group.items))continue;
    for(const item of group.items){
      if(!item||typeof item.id!=='string'||!item.id){
        throw new Error('Sofya Khomenko mastery authority found competency without stable id');
      }
      const level=Number(item.level);
      if(!Number.isInteger(level)||level<0||level>4){
        throw new Error('Sofya Khomenko mastery authority found invalid level for '+item.id);
      }
      if(Object.prototype.hasOwnProperty.call(levels,item.id)){
        throw new Error('Sofya Khomenko mastery authority found duplicate id: '+item.id);
      }
      levels[item.id]=level;
    }
  }
  window.STUDENT_MASTERY_AUTHORITY={
    version:1,
    basis:'Repository-authored baseline levels after the dated lesson overlays formerly embedded in index.html.',
    levels
  };
})();

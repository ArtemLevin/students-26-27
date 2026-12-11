(() => {
'use strict';
const groupDefs = window.EKATERINA_EGE_GROUP_DEFS || [];
if (groupDefs.length !== 20) throw new Error(`Ожидалось 20 секторов, получено ${groupDefs.length}`);

const coveredTitles = new Set([
  "Десятичные показатели степени","Дробная степень","Нулевая степень",
  "ОДЗ выражений с корнями и степенями","Отрицательная степень",
  "Переход от корня к дробной степени","Преобразование корней",
  "Приведение оснований к единому степенному виду","Разложение чисел на простые множители",
  "Свойство произведения степеней с одинаковым основанием",
  "Свойство частного степеней с одинаковым основанием","Степень произведения",
  "Степень степени","Степень частного"
]);
const masteredPowerTitles = new Set([
  "Десятичные показатели степени","Дробная степень","Отрицательная степень",
  "Приведение оснований к единому степенному виду","Разложение чисел на простые множители",
  "Свойство произведения степеней с одинаковым основанием",
  "Свойство частного степеней с одинаковым основанием","Степень произведения",
  "Степень степени","Степень частного"
]);
const equationTitles = new Set(["Показательные уравнения с одинаковыми основаниями"]);
const formulaTitles = new Set(["Подстановка чисел в формулу","Выражение неизвестной величины из формулы","Степенная зависимость в прикладной формуле"]);
const lesson1909PowerTitles = new Set([
  "Преобразование обыкновенных и десятичных дробей",
  "Десятичные показатели степени","Нулевая степень","Отрицательная степень",
  "Приведение оснований к единому степенному виду",
  "Свойство произведения степеней с одинаковым основанием",
  "Свойство частного степеней с одинаковым основанием",
  "Степень произведения","Степень степени","Степень частного"
]);
const graphTitles = new Set(["Чтение значения функции по графику","Графики показательных функций"]);
const vectorTitles = new Set([
  "Координаты вектора по координатам точек",
  "Длина вектора по координатам",
  "Сложение и вычитание векторов",
  "Умножение вектора на число",
  "Координаты линейной комбинации векторов",
  "Скалярное произведение в координатах",
  "Угол между векторами через скалярное произведение",
  "Перпендикулярность векторов"
]);
const vectorSupportTitles = new Set(["Векторный метод в планиметрии"]);
const lesson2509Level3Titles = new Set([
  "Равномерное движение по прямой",
  "Движение навстречу",
  "Движение вдогонку",
  "Движение по окружности",
  "Средняя скорость",
  "Моделирование условия уравнением",
  "Формулы движения"
]);
const lesson2509Level2Titles = new Set([
  "Движение по реке",
  "Производительность и время работы",
  "Трубы и резервуары",
  "Перевод единиц измерения",
  "Контроль размерности результата"
]);
const lesson2509SectionByTitle = new Map([
  ["Равномерное движение по прямой","#movement"],
  ["Движение навстречу","#movement"],
  ["Движение вдогонку","#movement"],
  ["Движение по окружности","#movement"],
  ["Движение по реке","#movement"],
  ["Средняя скорость","#special"],
  ["Производительность и время работы","#work"],
  ["Трубы и резервуары","#work"],
  ["Моделирование условия уравнением","#method"],
  ["Перевод единиц измерения","#method"],
  ["Формулы движения","#method"],
  ["Контроль размерности результата","#method"]
]);

const lesson2909Level2Titles = new Set([
  "Проценты как числовые множители",
  "Формулы процентов и концентраций",
  "Смеси и сплавы",
  "Растворы и концентрации",
  "Проценты и последовательные изменения",
  "Моделирование условия системой уравнений"
]);
const lesson2909EvidenceTitles = new Set([
  ...lesson2909Level2Titles,
  "Моделирование условия уравнением"
]);
const lesson2909SectionByTitle = new Map([
  ["Проценты как числовые множители","#percent"],
  ["Формулы процентов и концентраций","#model"],
  ["Смеси и сплавы","#cases"],
  ["Растворы и концентрации","#mixing"],
  ["Проценты и последовательные изменения","#percent"],
  ["Моделирование условия уравнением","#algorithm"],
  ["Моделирование условия системой уравнений","#algorithm"]
]);

const lesson0610CoveredTitles = new Set([
  "Формулы финансовых расчётов",
  "Проценты и последовательные изменения",
  "Сложный процент",
  "Ежегодное начисление процентов",
  "Вклад с пополнением"
]);
const lesson0610EvidenceTitles = new Set([...lesson0610CoveredTitles]);
const lesson0610SectionByTitle = new Map([
  ["Формулы финансовых расчётов","#coeff"],
  ["Проценты и последовательные изменения","#ledger"],
  ["Сложный процент","#ledger"],
  ["Ежегодное начисление процентов","#ledger"],
  ["Вклад с пополнением","#topup"]
]);

const evidence0809={date:'08.09.26',text:'Тема явно отработана в чек-листе и web-конспекте занятия 08.09.26 «Степени, корни и приведение к единому степенному виду».',web:'08.09.26.html',pdf:'../pdf_docs/08.09.26.pdf',tex:'../tex_docs/08.09.26.tex'};
const evidence1109={date:'11.09.26',text:'Навык закреплён в чек-листе и интерактивном занятии 11.09.26 «Степенные преобразования и показательные уравнения».',web:'11.09.26.html',pdf:'../pdf_docs/11.09.26.pdf',tex:'../tex_docs/11.09.26.tex'};
const evidence1509={date:'15.09.26',text:'Навык применён в прикладных задачах со степенями: перевод условия в формулу, факторизация, работа с порядком десятки, дробной и отрицательной степенью и проверка смысла ответа.',web:'15.09.26.html',lab:'15.09.26-lab.html',pdf:'../pdf_docs/15.09.26.pdf',tex:'../tex_docs/15.09.26.tex'};
const evidence1909={date:'19.09.26',text:'Навык отработан на занятии 19.09.26: свойства степеней и стандартный вид числа применялись в прикладных формулах; показательная функция восстанавливалась по узловым точкам с проверкой найденной формулы.',web:'19.09.26.html',lab:'19.09.26-lab.html',pdf:'../pdf_docs/19.09.26.pdf',tex:'../tex_docs/19.09.26.tex'};
const evidence2209={date:'22.09.26',text:'Навык отработан на занятии 22.09.26 «Векторы»: координаты и длина, покоординатные действия, линейная комбинация, скалярное произведение, угол и признак перпендикулярности; в геометрическом примере применено правило треугольника.',web:'22.09.26.html',tex:'../tex_docs/22.09.26.tex'};
const evidence2509For=(title,level)=>({
  date:'25.09.26',
  text:level===3
    ? 'Навык применялся на занятии 25.09.26 с уверенным воспроизведением основной схемы решения; уровень оставлен консервативно ниже полного освоения.'
    : 'Навык разбирался на занятии 25.09.26, но в соответствующем месте потребовалась опора или коррекция; поэтому зафиксирован уровень «с опорой».',
  web:`25.09.26.html${lesson2509SectionByTitle.get(title)||''}`,
  pdf:'../pdf_docs/25.09.26.pdf',
  tex:'../tex_docs/25.09.26.tex'
});
const evidence2909For=(title)=>({
  date:'29.09.26',
  text:lesson2909Level2Titles.has(title)
    ? 'Навык представлен и отработан в материале 29.09.26 по смесям, растворам и процентам. Отдельная фиксация полностью самостоятельного выполнения в источнике отсутствует, поэтому тема отмечена консервативно на уровне «с опорой».'
    : 'Навык вновь применён в материале 29.09.26 по смесям, растворам и процентам; ранее подтверждённый уровень самостоятельности сохранён.',
  web:`29.09.26.html${lesson2909SectionByTitle.get(title)||''}`,
  pdf:'../pdf_docs/29.09.26.pdf',
  tex:'../tex_docs/29.09.26.tex'
});

const evidence0610For=(title)=>({
  date:'06.10.26',
  text:'Навык представлен и практиковался на занятии 06.10.26 по вкладам и сложным процентам: использовались таблица по годам, повышающий коэффициент и схема пополнения. Отдельная оценка самостоятельности не фиксировалась, поэтому уровень мастерства автоматически не повышался.',
  web:`06.10.26.html${lesson0610SectionByTitle.get(title)||''}`,
  lab:'06.10.26-lab.html',
  pdf:'../pdf_docs/06.10.26.pdf',
  tex:'../tex_docs/06.10.26.tex'
});

const lesson0910EvidenceTitles = new Set([
  "Формулы финансовых расчётов",
  "Кредит с аннуитетной схемой",
  "Кредит с дифференцированными платежами",
  "Таблица платежей по кредиту",
  "Поиск процентной ставки"
]);
const lesson0910SectionByTitle = new Map([
  ["Формулы финансовых расчётов","#model"],
  ["Кредит с аннуитетной схемой","#annuity"],
  ["Кредит с дифференцированными платежами","#differentiated"],
  ["Таблица платежей по кредиту","#simulator"],
  ["Поиск процентной ставки","#differentiated"]
]);
const evidence0910For = (title) => ({
  date:'09.10.26',
  text:'Навык представлен и практиковался при разборе кредитных задач: аннуитетной, дифференцированной и произвольной схем, таблицы платежей и определения процентной ставки. Отдельная оценка самостоятельности не фиксировалась; прежний уровень освоения сохранён.',
  web:'09.10.26.html' + lesson0910SectionByTitle.get(title),
  pdf:'../pdf_docs/09.10.26.pdf',
  tex:'../tex_docs/09.10.26.tex'
});


const lesson1310EvidenceTitles = new Set([
  "Формулы финансовых расчётов",
  "Долг после очередного платежа",
  "Таблица платежей по кредиту",
  "Сумма выплат по кредиту",
  "Переплата по кредиту",
  "Поиск размера платежа",
  "Оптимизация финансового решения",
  "Сравнение финансовых сценариев"
]);
const lesson1310AnchorByTitle = new Map([
  ["Формулы финансовых расчётов","#model"],
  ["Долг после очередного платежа","#model"],
  ["Таблица платежей по кредиту","#simulator"],
  ["Сумма выплат по кредиту","#overpay"],
  ["Переплата по кредиту","#overpay"],
  ["Поиск размера платежа","#model"],
  ["Оптимизация финансового решения","#bounds"],
  ["Сравнение финансовых сценариев","#mixed"]
]);
const evidence1310For = (title)=>({
  date:'13.10.26',
  text:'Тема разобрана на занятии 13.10.26: произвольная схема погашения кредита, вычисление платежей по остаткам, переплата, система ограничений и смешанная схема. Обсуждение и работа с преподавателем сами по себе не подтверждают новый уровень самостоятельности.',
  web:'13.10.26.html'+lesson1310AnchorByTitle.get(title),
  pdf:'../pdf_docs/13.10.26.pdf',
  tex:'../tex_docs/13.10.26.tex'
});


const lesson1610EvidenceTitles = new Set([
  "Формулы финансовых расчётов",
  "Кредит с дифференцированными платежами",
  "Долг после очередного платежа",
  "Процент от остатка долга",
  "Таблица платежей по кредиту",
  "Сумма выплат по кредиту",
  "Переплата по кредиту",
  "Поиск процентной ставки",
  "Поиск размера платежа",
  "Сравнение финансовых сценариев"
]);
const lesson1610AnchorByTitle = new Map([
  ["Формулы финансовых расчётов","#formulas"],
  ["Кредит с дифференцированными платежами","#model"],
  ["Долг после очередного платежа","#ledger"],
  ["Процент от остатка долга","#ledger"],
  ["Таблица платежей по кредиту","#ledger"],
  ["Сумма выплат по кредиту","#formulas"],
  ["Переплата по кредиту","#formulas"],
  ["Поиск процентной ставки","#translation"],
  ["Поиск размера платежа","#formulas"],
  ["Сравнение финансовых сценариев","#choice"]
]);
const evidence1610For = (title)=>({
  date:'16.10.26',
  text:'На занятии 16.10.26 разобрана дифференцированная схема кредита: равное погашение основного долга, таблица, пять формул, переплата и перевод ограничений в уравнения. Задачи решались с поддержкой преподавателя; оснований для повышения уровня самостоятельного освоения нет.',
  web:'16.10.26.html'+lesson1610AnchorByTitle.get(title),
  lab:'16.10.26-lab.html',
  pdf:'../pdf_docs/16.10.26.pdf',
  tex:'../tex_docs/16.10.26.tex'
});


const lesson2010AnchorByTitle=new Map([
 ["Вклад с пополнением","#deposit"],
 ["Вклад со снятием","#deposit"],
 ["Кредит с аннуитетной схемой","#annuity"],
 ["Кредит с дифференцированными платежами","#compare"],
 ["Долг после очередного платежа","#annuity"],
 ["Процент от остатка долга","#annuity"],
 ["Таблица платежей по кредиту","#simulator"],
 ["Сумма выплат по кредиту","#compare"],
 ["Переплата по кредиту","#compare"],
 ["Поиск размера платежа","#annuity"],
 ["Сравнение финансовых сценариев","#compare"],
 ["Формулы финансовых расчётов","#annuity"]
]);
const lesson2010EvidenceTitles=new Set(lesson2010AnchorByTitle.keys());
const evidence2010For=title=>({
 date:'20.10.26',
 text:'Вклады с пополнением и снятием; вывод аннуитетного платежа, сумма выплат и переплата; сравнение с дифференцированной схемой. Разбирались примеры с поддержкой преподавателя. Повышать уровень освоения без отдельной диагностики оснований нет.',
 web:'20.10.26.html'+lesson2010AnchorByTitle.get(title)
});

const lesson2310EvidenceById=new Map(Object.entries({"ege27_08_005":{"anchor":"powers","relation":"practiced"},"ege27_08_006":{"anchor":"powers","relation":"practiced"},"ege27_08_007":{"anchor":"powers","relation":"practiced"},"ege27_08_011":{"anchor":"powers","relation":"practiced"},"ege27_08_012":{"anchor":"powers","relation":"practiced"},"ege27_08_015":{"anchor":"powers","relation":"practiced"},"ege27_07_007":{"anchor":"exponential","relation":"practiced"},"ege27_12_015":{"anchor":"exponential","relation":"practiced"},"ege27_12_001":{"anchor":"exponential","relation":"touched"},"ege27_02_001":{"anchor":"vectors","relation":"practiced"},"ege27_02_002":{"anchor":"vectors","relation":"practiced"},"ege27_02_005":{"anchor":"vectors","relation":"practiced"},"ege27_02_007":{"anchor":"vectors","relation":"practiced"},"ege27_02_009":{"anchor":"vectors","relation":"practiced"},"ege27_11_002":{"anchor":"motion","relation":"practiced"},"ege27_11_004":{"anchor":"motion","relation":"touched"},"ege27_11_005":{"anchor":"motion","relation":"practiced"},"ege27_11_015":{"anchor":"motion","relation":"practiced"},"ege27_11_007":{"anchor":"work","relation":"practiced"},"ege27_11_008":{"anchor":"work","relation":"practiced"}}));
const evidence2310For=(skill)=>({date:'23.10.26',text:'Комплексное повторение по занятию 23.10.26: метод разбирался с преподавателем. Новый уровень самостоятельного освоения по факту повторения не устанавливается.',web:'23.10.26.html#'+skill.anchor});


const lesson2710EvidenceById=new Map(Object.entries({"ege27_10_001":{"anchor":"linear","relation":"touched"},"ege27_10_002":{"anchor":"linear","relation":"touched"},"ege27_10_003":{"anchor":"linear","relation":"touched"},"ege27_10_004":{"anchor":"linear","relation":"touched"},"ege27_10_005":{"anchor":"quadratic","relation":"touched"},"ege27_10_014":{"anchor":"domain","relation":"touched"},"ege27_07_002":{"anchor":"quadratic","relation":"touched"},"ege27_07_016":{"anchor":"domain","relation":"touched"},"ege27_16_002":{"anchor":"quadratic","relation":"touched"},"ege27_12_012":{"anchor":"quadratic","relation":"touched"},"ege27_17_002":{"anchor":"domain","relation":"touched"}}));
const evidence2710For=skill=>({date:'27.10.26',text:'На занятии рассмотрены прикладные формулы, квадратичные модели и проверка физической допустимости ответа. Самостоятельная диагностика не проводилась, подтверждённые уровни освоения сохраняются.',web:'27.10.26.html#'+skill.anchor,pdf:'../pdf_docs/27.10.26.pdf',tex:'../tex_docs/27.10.26.tex'});

const lesson2810EvidenceById=new Map(Object.entries({"ege27_04_014":{"anchor":"positions","relation":"practiced"},"ege27_20_015":{"anchor":"order","relation":"practiced"}}));
const evidence2810For=skill=>({date:'28.10.26',text:'На занятии отработаны метод позиций, правило умножения, различение выбора с учётом и без учёта порядка. Уровни освоения не повышаются без отдельной диагностики.',web:'28.10.26.html#'+skill.anchor,lab:'28.10.26-lab.html',pdf:'../pdf_docs/28.10.26.pdf',tex:'../tex_docs/28.10.26.tex'});
const lesson0611EvidenceById=new Map(Object.entries({"ege27_04_002":{"anchor":"outcomes","relation":"practiced"},"ege27_04_003":{"anchor":"complement","relation":"practiced"},"ege27_04_004":{"anchor":"events","relation":"touched"},"ege27_04_006":{"anchor":"events","relation":"practiced"},"ege27_04_013":{"anchor":"complement","relation":"practiced"},"ege27_05_006":{"anchor":"trials","relation":"practiced"},"ege27_05_007":{"anchor":"bernoulli","relation":"practiced"},"ege27_05_008":{"anchor":"bernoulli","relation":"practiced"}}));
const evidence0611For=skill=>({date:'06.11.26',text:'На занятии разобраны равновероятные исходы, противоположные события, независимые испытания и формула Бернулли. Результаты самостоятельной диагностики не фиксировались, уровень освоения не менялся.',web:'06.11.26.html#'+skill.anchor,lab:'06.11.26-lab.html',pdf:'../pdf_docs/06.11.26.pdf',tex:'../tex_docs/06.11.26.tex'});
const lesson1112EvidenceById=new Map(Object.entries({"ege27_03_001":{"anchor":"cube","relation":"practiced"},"ege27_03_003":{"anchor":"sections","relation":"practiced"},"ege27_03_010":{"anchor":"rhombus","relation":"practiced"},"ege27_03_011":{"anchor":"prism","relation":"practiced"},"ege27_01_002":{"anchor":"rhombus","relation":"practiced"},"ege27_01_006":{"anchor":"prism","relation":"practiced"},"ege27_01_011":{"anchor":"sections","relation":"practiced"},"ege27_01_020":{"anchor":"rhombus","relation":"practiced"},"ege27_01_022":{"anchor":"rhombus","relation":"practiced"},"ege27_01_010":{"anchor":"sections","relation":"touched"}}));
const evidence1112For=skill=>({date:'11.12.26',text:(skill.relation==='practiced'?'Навык отрабатывался на занятии по кубу и прямым призмам.':'Навык рассмотрен при сравнении площадей оснований.')+' Диагностический уровень сохранён.',web:'11.12.26.html#'+skill.anchor,lab:'11.12.26-lab.html',pdf:'../pdf_docs/11.12.26.pdf',tex:'../tex_docs/11.12.26.tex'});
const lesson0512EvidenceById=new Map(Object.entries({"ege27_12_001":{"anchor":"graphs","relation":"touched"},"ege27_12_002":{"anchor":"hyperbola","relation":"touched"},"ege27_12_003":{"anchor":"hyperbola","relation":"touched"},"ege27_12_004":{"anchor":"graphs","relation":"touched"},"ege27_12_005":{"anchor":"graphs","relation":"practiced"},"ege27_12_018":{"anchor":"hyperbola","relation":"touched"},"ege27_16_004":{"anchor":"intervals","relation":"practiced"},"ege27_16_005":{"anchor":"intervals","relation":"practiced"},"ege27_16_017":{"anchor":"graphs","relation":"touched"},"ege27_16_018":{"anchor":"intervals","relation":"practiced"},"ege27_03_001":{"anchor":"cube","relation":"practiced"},"ege27_03_002":{"anchor":"solid","relation":"practiced"},"ege27_03_010":{"anchor":"solid","relation":"practiced"},"ege27_03_011":{"anchor":"solid","relation":"practiced"}}));
const evidence0512For=skill=>({date:'05.12.26',text:'Занятие 04.12: '+(skill.relation==='practiced'?'навык отрабатывался на задачах.':'Навык рассмотрен.')+' Диагностический уровень сохранён.',web:'05.12.26.html#'+skill.anchor,lab:'05.12.26-lab.html',pdf:'../pdf_docs/05.12.26.pdf',tex:'../tex_docs/05.12.26.tex'});
const lesson1111EvidenceById=new Map(Object.entries({"ege27_04_001":{"anchor":"outcomes","relation":"touched"},"ege27_04_002":{"anchor":"outcomes","relation":"practiced"},"ege27_04_014":{"anchor":"outcomes","relation":"practiced"},"ege27_04_008":{"anchor":"conditional","relation":"touched"},"ege27_04_003":{"anchor":"independent","relation":"practiced"},"ege27_04_006":{"anchor":"independent","relation":"practiced"},"ege27_04_013":{"anchor":"independent","relation":"practiced"},"ege27_05_007":{"anchor":"bernoulli","relation":"practiced"},"ege27_05_008":{"anchor":"bernoulli","relation":"practiced"}}));
const evidence1111For=skill=>({date:'11.11.26',text:'Разобраны равновозможные исходы, порядок выбора, независимость, формула Бернулли и вероятности интервалов. Самостоятельная диагностика не фиксировалась; уровни освоения сохранены.',web:'11.11.26.html#'+skill.anchor,lab:'11.11.26-lab.html',pdf:'../pdf_docs/11.11.26.pdf',tex:'../tex_docs/11.11.26.tex'});

const groups=groupDefs.map((def,groupIndex)=>{
  const number=groupIndex+1;
  const groupId=`ege27_${String(number).padStart(2,'0')}`;
  return{
    id:groupId,
    short:def.short,
    title:def.title,
    summary:def.summary,
    items:def.titles.map((title,itemIndex)=>{
      const isPowerSkill=number===8&&coveredTitles.has(title);
      const isMasteredPower=number===8&&masteredPowerTitles.has(title);
      const isEquationSkill=number===7&&equationTitles.has(title);
      const isFormulaSkill=number===10&&formulaTitles.has(title);
      const isLesson1909Power=number===8&&lesson1909PowerTitles.has(title);
      const isGraphSkill=number===12&&graphTitles.has(title);
      const isVectorSkill=number===2&&vectorTitles.has(title);
      const isVectorSupport=number===2&&vectorSupportTitles.has(title);
      const isLesson2509Level3=(number===11||number===10)&&lesson2509Level3Titles.has(title);
      const isLesson2509Level2=(number===11||number===10)&&lesson2509Level2Titles.has(title);
      const isLesson2909Level2=(number===8||number===10||number===11)&&lesson2909Level2Titles.has(title);
      const hasLesson2909Evidence=(number===8||number===10||number===11)&&lesson2909EvidenceTitles.has(title);
      const hasLesson0610Evidence=(number===10||number===11||number===13)&&lesson0610EvidenceTitles.has(title);
      const hasLesson0910Evidence=(number===10||number===13)&&lesson0910EvidenceTitles.has(title);
      const hasLesson1310Evidence=(number===10||number===13)&&lesson1310EvidenceTitles.has(title);
      const hasLesson1610Evidence=(number===10||number===13)&&lesson1610EvidenceTitles.has(title);
      const hasLesson2010Evidence=(number===10||number===13)&&lesson2010EvidenceTitles.has(title);

      const level=isMasteredPower?4:
        isLesson2509Level3?3:
        isLesson2509Level2?2:
        isLesson2909Level2?2:
        isVectorSkill?3:
        isPowerSkill?3:
        isLesson1909Power?3:
        isFormulaSkill?3:
        isGraphSkill?3:
        isVectorSupport?2:
        isEquationSkill?2:0;

      const evidence=[];
      if(isMasteredPower) evidence.push({...evidence0809},{...evidence1109},{...evidence1509});
      else if(isPowerSkill) evidence.push({...evidence0809},{...evidence1109});
      else if(isFormulaSkill) evidence.push({...evidence1509});
      else if(isEquationSkill) evidence.push({...evidence1109});

      if(isLesson1909Power||isGraphSkill||isFormulaSkill||isEquationSkill) evidence.push({...evidence1909});
      if(isVectorSkill||isVectorSupport) evidence.push({...evidence2209});
      if(isLesson2509Level3) evidence.push(evidence2509For(title,3));
      if(isLesson2509Level2) evidence.push(evidence2509For(title,2));
      if(hasLesson2909Evidence) evidence.push(evidence2909For(title));
      if(hasLesson0610Evidence) evidence.push(evidence0610For(title));
      if(hasLesson0910Evidence) evidence.push(evidence0910For(title));
      if(hasLesson1310Evidence) evidence.push(evidence1310For(title));
      if(hasLesson1610Evidence) evidence.push(evidence1610For(title));
      if(hasLesson2010Evidence) evidence.push(evidence2010For(title));

      const id=`${groupId}_${String(itemIndex+1).padStart(3,'0')}`;
      if(lesson2310EvidenceById.has(id)) evidence.push(evidence2310For(lesson2310EvidenceById.get(id)));
       if(lesson2710EvidenceById.has(id)) evidence.push(evidence2710For(lesson2710EvidenceById.get(id)));
      if(lesson2810EvidenceById.has(id)) evidence.push(evidence2810For(lesson2810EvidenceById.get(id)));
      if(lesson0611EvidenceById.has(id)) evidence.push(evidence0611For(lesson0611EvidenceById.get(id)));
      if(lesson1111EvidenceById.has(id)) evidence.push(evidence1111For(lesson1111EvidenceById.get(id)));
      if(lesson0512EvidenceById.has(id)) evidence.push(evidence0512For(lesson0512EvidenceById.get(id)));
      if(lesson1112EvidenceById.has(id)) evidence.push(evidence1112For(lesson1112EvidenceById.get(id)));
      return{
        id,title,
        description:`${title}. Конкретный навык сектора «${def.title}»: распознать тип задачи, выбрать корректный метод и получить проверяемый результат.`,
        diagnostic:def.diagnosticTemplate.replace('{title}',title),
        level,
        ...(evidence.length?{evidence}:{})
      };
    })
  };
});

window.COMPETENCY_MAP_DATA={
  meta:{
    student:'ekaterina_gnedkova',
    studentName:'Екатерина Гнедкова',
    teacher:'Лёвин Артём Александрович',
    program:'подготовка к ЕГЭ по профильной математике',
    examVersion:'проект ЕГЭ-2027',
    updated:'11.12.26',
    sourceNote:'Структура актуализирована по проектам документов ФИПИ ЕГЭ-2027; подтверждённые уровни уточняются по материалам занятий.'
  },
  storage:{
    levels:'ekaterina_gnedkova-ege_profile_2027-competency-map',
    repeat:'ekaterina_gnedkova-ege_profile_2027-repeat',
    theme:'ekaterina_gnedkova-ege_profile_2027-theme'
  },
  materials:[
    {"date":"11.12.26","title":"Куб и прямые призмы","summary":"Площади, объёмы и сечения: куб, основания прямых призм, средняя линия треугольника, большая диагональ шестиугольника. 10 задач и цифровая лаборатория.","web":"11.12.26.html","lab":"11.12.26-lab.html","pdf":"../pdf_docs/11.12.26.pdf","tex":"../tex_docs/11.12.26.tex"},
    {"date":"05.12.26","title":"Дробно-линейная функция, метод интервалов и стереометрия","summary":"Восстановление гиперболы по асимптотам и точке, знаки дробно-рациональной функции, объём, площадь и диагонали параллелепипеда и куба. Материал занятия 4 декабря; 10 задач и цифровая лаборатория.","web":"05.12.26.html","lab":"05.12.26-lab.html","pdf":"../pdf_docs/05.12.26.pdf","tex":"../tex_docs/05.12.26.tex"},
    {date:'11.11.26',title:'Теория вероятностей и случайные события',summary:'Равновозможные исходы, выбор без возвращения, независимость, формула Бернулли, интервалы, 10 задач и лаборатория по 36 исходам.',web:'11.11.26.html',lab:'11.11.26-lab.html',pdf:'../pdf_docs/11.11.26.pdf',tex:'../tex_docs/11.11.26.tex'},
    {date:'06.11.26',title:'Независимые испытания',summary:'Равновероятные исходы, противоположное событие, формула Бернулли, 10 заданий «Путь А» и интерактивная лаборатория.',web:'06.11.26.html',lab:'06.11.26-lab.html',pdf:'../pdf_docs/06.11.26.pdf',tex:'../tex_docs/06.11.26.tex'},
    {date:'28.10.26',title:'Основы комбинаторики: метод позиций и правило умножения',summary:'Метод позиций, факториал, порядок выбора, ограничения на цифры и число диагоналей. 10 задач и цифровая лаборатория.',web:'28.10.26.html',lab:'28.10.26-lab.html',pdf:'../pdf_docs/28.10.26.pdf',tex:'../tex_docs/28.10.26.tex'},
    {date:'27.10.26',title:'Задачи прикладного характера',summary:'Приращение величин, парабола и порог, температура, допустимость физических корней. Восемь разобранных примеров, без тренировки.',web:'27.10.26.html',lab:'27.10.26-lab.html',pdf:'../pdf_docs/27.10.26.pdf',tex:'../tex_docs/27.10.26.tex'},
    {date:'23.10.26',title:'Комплексное повторение',summary:'Степени, показательные уравнения и функция по точкам, векторы, движение и этапы совместной работы.',web:'23.10.26.html'},
    {date:'20.10.26',title:'Вклады и аннуитетный кредит',summary:'Равный платёж, проценты и остаток долга, переплата, сравнение двух схем; интерактивный расчёт и 10 заданий.',web:'20.10.26.html'},
    {date:'16.10.26',title:'Дифференцированное погашение кредита',summary:'Пять формул, равное уменьшение основного долга, переплата и ограничения по платежам.',web:'16.10.26.html',lab:'16.10.26-lab.html',pdf:'../pdf_docs/16.10.26.pdf',tex:'../tex_docs/16.10.26.tex',image:'../images/16.10.26.png'},
    {date:'13.10.26',title:'Произвольные схемы погашения кредита',summary:'Расчёт платежей по остаткам долга, переплата, система неравенств и смешанная схема.',web:'13.10.26.html',pdf:'../pdf_docs/13.10.26.pdf',tex:'../tex_docs/13.10.26.tex',image:'../images/13.10.26.png'},
    {date:'09.10.26',title:'Кредитные задачи: три схемы погашения',summary:'Аннуитетная, дифференцированная и произвольная схемы; таблица долга и платежей, поиск ставки.',web:'09.10.26.html',pdf:'../pdf_docs/09.10.26.pdf',tex:'../tex_docs/09.10.26.tex',image:'../images/09.10.26.png'},
    {date:'06.10.26',title:'Вклады и сложные проценты',summary:'Таблица по годам, сложные проценты, повышающий коэффициент и дополнительные взносы.',web:'06.10.26.html',lab:'06.10.26-lab.html',pdf:'../pdf_docs/06.10.26.pdf',tex:'../tex_docs/06.10.26.tex',image:'../images/06.10.26.png'},
    {date:'29.09.26',title:'Смеси, растворы и проценты',summary:'Баланс массы компонента, растворы и сплавы, вода и чистое вещество, высушивание, процентные коэффициенты и системы уравнений.',web:'29.09.26.html',pdf:'../pdf_docs/29.09.26.pdf',tex:'../tex_docs/29.09.26.tex'},
    {date:'25.09.26',title:'Текстовые задачи',summary:'Табличный метод: движение навстречу и вдогонку, круговая трасса, река, средняя скорость, протяжённые тела, производительность и перевод условия в уравнение.',web:'25.09.26.html',pdf:'../pdf_docs/25.09.26.pdf',tex:'../tex_docs/25.09.26.tex'},
    {date:'22.09.26',title:'Векторы',summary:'Координаты и длина вектора, действия и линейная комбинация, скалярное произведение, угол, перпендикулярность и геометрическое сложение.',web:'22.09.26.html',tex:'../tex_docs/22.09.26.tex'},
    {date:'19.09.26',title:'Степени и показательная функция',summary:'Свойства степеней, стандартный вид числа, прикладные степенные зависимости, показательная функция и метод узловых точек.',web:'19.09.26.html',lab:'19.09.26-lab.html',pdf:'../pdf_docs/19.09.26.pdf',tex:'../tex_docs/19.09.26.tex'},
    {date:'15.09.26',title:'Степени в прикладных задачах',summary:'Перевод текста в формулу, степенной вид, факторизация, порядок десятки, обратные показатели и проверка допустимого ответа.',web:'15.09.26.html',lab:'15.09.26-lab.html',pdf:'../pdf_docs/15.09.26.pdf',tex:'../tex_docs/15.09.26.tex'},
    {date:'11.09.26',title:'Степенные преобразования и показательные уравнения',summary:'Единые основания и показатели, вынесение общей степени, обратный показатель, ОДЗ и четыре схемы показательных уравнений.',web:'11.09.26.html',lab:'11.09.26-lab.html',pdf:'../pdf_docs/11.09.26.pdf',tex:'../tex_docs/11.09.26.tex'},
    {date:'08.09.26',title:'Степени, корни и приведение к единому степенному виду',summary:'Вычисления и преобразования: свойства степеней, дробные и отрицательные показатели, корни, приведение оснований к общему виду и ОДЗ.',web:'08.09.26.html',pdf:'../pdf_docs/08.09.26.pdf',tex:'../tex_docs/08.09.26.tex'}
  ],
  repeatTopics:[],
  groups
};
delete window.EKATERINA_EGE_GROUP_DEFS;
})();
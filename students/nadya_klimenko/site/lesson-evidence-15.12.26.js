(()=>{"use strict";const data=window.COMPETENCY_MAP_DATA;if(!data||!Array.isArray(data.groups))return;const evidence={
  "model_06": [
    "motion",
    "Расчёт пути по скорости и времени",
    "practiced"
  ],
  "dec_12": [
    "motion",
    "Согласование единиц времени и скорости",
    "touched"
  ],
  "model_07": [
    "directions",
    "Скорость сближения при встречном движении",
    "practiced"
  ],
  "ratio_11": [
    "opposite",
    "Увеличение скорости на 25 процентов",
    "practiced"
  ],
  "model_08": [
    "catchup",
    "Догонка с неодновременным выездом",
    "practiced"
  ],
  "model_01": [
    "model",
    "Перевод условия в уравнение",
    "practiced"
  ],
  "model_02": [
    "model",
    "Выбор времени мотоциклиста как неизвестной",
    "practiced"
  ],
  "model_03": [
    "model",
    "Выражение времени и пути через неизвестную",
    "practiced"
  ],
  "alg_12": [
    "model",
    "Составление уравнения равных путей",
    "practiced"
  ],
  "alg_13": [
    "equations",
    "Деление обеих частей и общий множитель",
    "practiced"
  ],
  "frac_07": [
    "fractions",
    "Основное свойство дроби",
    "touched"
  ],
  "dec_08": [
    "fractions",
    "Переход к десятичной дроби",
    "practiced"
  ],
  "model_16": [
    "catchup",
    "Сравнение двух методов решения",
    "touched"
  ],
  "alg_14": [
    "algorithm",
    "Проверка найденного решения",
    "touched"
  ],
  "strategy_02": [
    "model",
    "Таблица скорости, времени, пути",
    "practiced"
  ],
  "strategy_10": [
    "algorithm",
    "Контроль единиц и смысла ответа",
    "touched"
  ]
};for(const group of data.groups)for(const item of group.items||[]){const e=evidence[item.id];if(!e)continue;item.evidence=Array.isArray(item.evidence)?item.evidence.filter(x=>x&&x.date!=="15.12.26"):[];item.evidence.unshift({date:"15.12.26",relation:e[2],text:e[1],href:"15.12.26.html#"+e[0]});}data.updated="15.12.26";data.latestLesson={date:"15.12.26",title:"Задачи на движение: математическая модель и составление уравнений",href:"15.12.26.html"};})();

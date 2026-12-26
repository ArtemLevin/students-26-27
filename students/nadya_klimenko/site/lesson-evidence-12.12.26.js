(()=>{"use strict";const data=window.COMPETENCY_MAP_DATA;if(!data||!Array.isArray(data.groups))return;const evidence={
  "model_01": [
    "model",
    "Перевод условия в уравнение"
  ],
  "model_02": [
    "model",
    "Выбор и обозначение неизвестной"
  ],
  "model_03": [
    "model",
    "Выражение связанных величин"
  ],
  "model_04": [
    "comparison",
    "Сравнение на несколько и в несколько раз"
  ],
  "model_05": [
    "purchase",
    "Цена, количество и стоимость"
  ],
  "model_06": [
    "motion",
    "Скорость, время и путь"
  ],
  "model_10": [
    "work",
    "Производительность, время и работа"
  ],
  "model_11": [
    "work",
    "Совместная работа"
  ],
  "model_12": [
    "fractions",
    "Доли целого и остатка"
  ],
  "frac_15": [
    "remainder",
    "Нахождение доли остатка"
  ],
  "alg_12": [
    "model",
    "Составление уравнения"
  ],
  "alg_13": [
    "fractions",
    "Умножение обеих частей уравнения"
  ],
  "alg_14": [
    "algorithm",
    "Проверка решения"
  ],
  "strategy_02": [
    "model",
    "Табличный метод"
  ],
  "strategy_10": [
    "algorithm",
    "Единицы измерения и проверка ответа"
  ]
};for(const group of data.groups)for(const item of group.items||[]){const e=evidence[item.id];if(!e)continue;item.evidence=Array.isArray(item.evidence)?item.evidence.filter(x=>x&&x.date!=="12.12.26"):[];item.evidence.unshift({date:"12.12.26",relation:"touched",text:e[1],href:"12.12.26.html#"+e[0]});}data.updated="12.12.26";data.latestLesson={date:"12.12.26",title:"Текстовые задачи. Табличный метод составления уравнений",href:"12.12.26.html"};})();

(() => {
  'use strict';
  const data=window.COMPETENCY_MAP_DATA;
  if(!data||!Array.isArray(data.groups))return;
  const byId=new Map(data.groups.flatMap(group=>(group.items||[]).map(item=>[item.id,item])));
  const sources=[
  [
    "eq_01",
    "forms",
    "touched",
    "Обозначали неизвестное буквой x."
  ],
  [
    "eq_03",
    "forms",
    "practiced",
    "Выполняли разминку на неизвестное слагаемое."
  ],
  [
    "eq_04",
    "forms",
    "practiced",
    "Решали уравнения с неизвестным уменьшаемым."
  ],
  [
    "eq_05",
    "forms",
    "practiced",
    "Решали уравнения с неизвестным вычитаемым."
  ],
  [
    "eq_06",
    "forms",
    "practiced",
    "Отрабатывали нахождение неизвестного множителя."
  ],
  [
    "eq_07",
    "forms",
    "practiced",
    "Решали уравнения с неизвестным делимым."
  ],
  [
    "eq_08",
    "layers",
    "practiced",
    "Выражали неизвестный делитель и составной знаменатель."
  ],
  [
    "eq_17",
    "sequence",
    "practiced",
    "Решали многошаговые уравнения, последовательно выражая фрагмент с x."
  ],
  [
    "frac_ops_11",
    "fractions",
    "practiced",
    "Делили обыкновенные дроби при нахождении неизвестного множителя."
  ],
  [
    "frac_ops_12",
    "fractions",
    "practiced",
    "Переводили смешанное число в неправильную дробь для вычисления."
  ],
  [
    "frac_ops_03",
    "fractions",
    "practiced",
    "Находили общий знаменатель при вычислениях."
  ],
  [
    "dec_09",
    "fractions",
    "practiced",
    "Складывали десятичные дроби по разрядам."
  ],
  [
    "eq_09",
    "sequence",
    "touched",
    "Проверка корня подстановкой представлена в пособии."
  ],
  [
    "eq_11",
    "word",
    "touched",
    "Разобрали перевод словесных условий в буквенные выражения."
  ],
  [
    "word_02",
    "word",
    "touched",
    "Разобрали выбор неизвестной величины в текстовой задаче."
  ],
  [
    "word_04",
    "word",
    "touched",
    "Преподаватель разобрал составление таблицы для задачи о карандашах."
  ],
  [
    "word_16",
    "word",
    "touched",
    "Разобрали проверку обоих условий и допустимость количеств."
  ]
];
  for(const [id,anchor,relation,description] of sources){
    const item=byId.get(id);
    if(!item)continue;
    const previous=String(item.evidence?.date||'');
    const parts=previous.match(/^(\d{2})\.(\d{2})\.(\d{2}|\d{4})$/);
    const iso=parts?(parts[3].length===2?'20'+parts[3]:parts[3])+'-'+parts[2]+'-'+parts[1]:previous;
    if(/^\d{4}-\d{2}-\d{2}$/.test(iso)&&iso>'2026-12-08')continue;
    item.evidence={date:'08.12.26',text:description+' Уровень освоения не изменён: отдельная диагностика не проводилась.',href:'08.12.26.html#'+anchor,texHref:'../tex_docs/08.12.26.tex'};
  }
  data.meta.updated='08.12.2026';
  data.meta.sourceNote='Добавлено занятие 08.12.26 об уравнениях. Подтверждённые уровни освоения сохранены.';
  data.meta.material={title:"Уравнения: обратные действия, дроби и текстовые задачи",date:'08.12.26',pdf:'../pdf_docs/08.12.26.pdf'};
})();

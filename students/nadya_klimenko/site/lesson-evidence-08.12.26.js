(()=>{"use strict";
const data=window.COMPETENCY_MAP_DATA;
if(!data||!Array.isArray(data.groups))return;
const evidence={
  "alg_11": [
    "components",
    "Правила нахождения неизвестного компонента, включая вычитаемое и делитель."
  ],
  "alg_04": [
    "brackets",
    "Раскрытие скобок распределительным свойством."
  ],
  "alg_05": [
    "brackets",
    "Приведение подобных слагаемых."
  ],
  "frac_09": [
    "fractions",
    "Приведение дробей с числовыми знаменателями к общему знаменателю."
  ],
  "frac_11": [
    "fractions",
    "Сложение дробей с разными знаменателями."
  ],
  "dec_06": [
    "components",
    "Правило деления десятичных дробей."
  ],
  "alg_13": [
    "both",
    "Решение уравнений одинаковыми действиями с обеими частями."
  ],
  "alg_14": [
    "algorithm",
    "Проверка найденного корня подстановкой в исходное уравнение."
  ]
};
for(const group of data.groups)for(const item of group.items||[]){
 const entry=evidence[item.id];if(!entry)continue;
 item.evidence=Array.isArray(item.evidence)?item.evidence.filter(x=>x&&x.date!=="08.12.26"):[];
 item.evidence.unshift({date:"08.12.26",relation:"touched",text:entry[1],href:"08.12.26.html#"+entry[0]});
}
data.updated="08.12.26";
data.latestLesson={date:"08.12.26",title:"Решение многокомпонентных уравнений",href:"08.12.26.html"};
})();

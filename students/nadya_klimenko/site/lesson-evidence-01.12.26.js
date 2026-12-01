(()=>{"use strict";
const data=window.COMPETENCY_MAP_DATA;
if(!data||!Array.isArray(data.groups))return;
const evidence={
  "geo3_08": [
    "circle",
    "Введены центр и окружность."
  ],
  "geo3_09": [
    "radius",
    "Определение радиуса и его связь с диаметром."
  ],
  "geo3_10": [
    "diameter",
    "Определение диаметра и вычисление по длине окружности."
  ],
  "geo3_11": [
    "circle",
    "Различие окружности и круга."
  ],
  "geo3_03": [
    "units",
    "Линейные и квадратные единицы."
  ],
  "ratio_08": [
    "change",
    "Прямая пропорциональность длины окружности диаметру."
  ],
  "alg_07": [
    "area",
    "Формула площади круга как модель зависимости."
  ]
};
for(const group of data.groups)for(const item of group.items||[]){
 const entry=evidence[item.id];if(!entry)continue;
 item.evidence=Array.isArray(item.evidence)?item.evidence.filter(x=>x&&x.date!=="01.12.26"):[];
 item.evidence.unshift({date:"01.12.26",relation:"touched",text:entry[1],href:"01.12.26.html#"+entry[0]});
}
data.updated="01.12.26";
data.latestLesson={date:"01.12.26",title:"Длина окружности и площадь круга",href:"01.12.26.html"};
})();

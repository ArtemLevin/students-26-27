// Provision a new cabinet using the repository-native scaffolder; preserve pre-existing materials.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createStudent} from './create-student.mjs';
const root=process.cwd(),studentId='agnia',studentName='Агния Амбарцумова',program='Математика · 6 класс';
const dir=path.join(root,'students',studentId),roster=path.join(root,'design-system/STUDENT_ROSTER.md'),baseline=path.join(root,'pipeline/migration/baseline.json');
const groups=[
  {
    "id": "m6_natural",
    "name": "Натуральные числа и делимость",
    "items": [
      {
        "id": "m6_natural_01",
        "title": "Письменные и устные арифметические действия"
      },
      {
        "id": "m6_natural_02",
        "title": "Порядок действий и скобки"
      },
      {
        "id": "m6_natural_03",
        "title": "Округление и прикидка"
      },
      {
        "id": "m6_natural_04",
        "title": "Степень числа, квадрат и куб"
      },
      {
        "id": "m6_natural_05",
        "title": "Делитель, кратное, остаток"
      },
      {
        "id": "m6_natural_06",
        "title": "Признаки делимости на 2, 3, 5, 9 и 10"
      },
      {
        "id": "m6_natural_07",
        "title": "Простые и составные числа"
      },
      {
        "id": "m6_natural_08",
        "title": "Разложение на простые множители"
      },
      {
        "id": "m6_natural_09",
        "title": "Наибольший общий делитель"
      },
      {
        "id": "m6_natural_10",
        "title": "Наименьшее общее кратное"
      }
    ]
  },
  {
    "id": "m6_fraction",
    "name": "Обыкновенные дроби",
    "items": [
      {
        "id": "m6_fraction_01",
        "title": "Основное свойство и сокращение дроби"
      },
      {
        "id": "m6_fraction_02",
        "title": "Приведение к общему знаменателю"
      },
      {
        "id": "m6_fraction_03",
        "title": "Сравнение дробей"
      },
      {
        "id": "m6_fraction_04",
        "title": "Смешанные числа и неправильные дроби"
      },
      {
        "id": "m6_fraction_05",
        "title": "Сложение и вычитание дробей"
      },
      {
        "id": "m6_fraction_06",
        "title": "Умножение дробей"
      },
      {
        "id": "m6_fraction_07",
        "title": "Взаимно обратные числа и деление дробей"
      },
      {
        "id": "m6_fraction_08",
        "title": "Вычисление выражений с дробями"
      },
      {
        "id": "m6_fraction_09",
        "title": "Нахождение части от целого"
      },
      {
        "id": "m6_fraction_10",
        "title": "Нахождение целого по его части"
      }
    ]
  },
  {
    "id": "m6_decimal",
    "name": "Десятичные дроби",
    "items": [
      {
        "id": "m6_decimal_01",
        "title": "Сравнение и округление десятичных дробей"
      },
      {
        "id": "m6_decimal_02",
        "title": "Сложение и вычитание"
      },
      {
        "id": "m6_decimal_03",
        "title": "Умножение"
      },
      {
        "id": "m6_decimal_04",
        "title": "Деление"
      },
      {
        "id": "m6_decimal_05",
        "title": "Умножение и деление на разрядную единицу"
      },
      {
        "id": "m6_decimal_06",
        "title": "Переход между десятичной и обыкновенной дробью"
      },
      {
        "id": "m6_decimal_07",
        "title": "Смешанные числовые выражения"
      }
    ]
  },
  {
    "id": "m6_ratio",
    "name": "Отношения, пропорции и проценты",
    "items": [
      {
        "id": "m6_ratio_01",
        "title": "Отношение двух чисел"
      },
      {
        "id": "m6_ratio_02",
        "title": "Основное свойство пропорции"
      },
      {
        "id": "m6_ratio_03",
        "title": "Проверка равенства отношений"
      },
      {
        "id": "m6_ratio_04",
        "title": "Нахождение неизвестного члена пропорции"
      },
      {
        "id": "m6_ratio_05",
        "title": "Пропорции с дробными данными"
      },
      {
        "id": "m6_ratio_06",
        "title": "Составление пропорции из четырёх чисел"
      },
      {
        "id": "m6_ratio_07",
        "title": "Прямая пропорциональность"
      },
      {
        "id": "m6_ratio_08",
        "title": "Обратная пропорциональность"
      },
      {
        "id": "m6_ratio_09",
        "title": "Задачи на прямую пропорциональность"
      },
      {
        "id": "m6_ratio_10",
        "title": "Задачи на обратную пропорциональность"
      },
      {
        "id": "m6_ratio_11",
        "title": "Масштаб"
      },
      {
        "id": "m6_ratio_12",
        "title": "Процент от числа"
      },
      {
        "id": "m6_ratio_13",
        "title": "Число по его проценту"
      },
      {
        "id": "m6_ratio_14",
        "title": "Процентное отношение величин"
      },
      {
        "id": "m6_ratio_15",
        "title": "Увеличение и уменьшение на процент"
      }
    ]
  },
  {
    "id": "m6_signed",
    "name": "Положительные и отрицательные числа",
    "items": [
      {
        "id": "m6_signed_01",
        "title": "Целые и рациональные числа"
      },
      {
        "id": "m6_signed_02",
        "title": "Координатная прямая"
      },
      {
        "id": "m6_signed_03",
        "title": "Противоположные числа"
      },
      {
        "id": "m6_signed_04",
        "title": "Модуль числа"
      },
      {
        "id": "m6_signed_05",
        "title": "Сравнение чисел разных знаков"
      },
      {
        "id": "m6_signed_06",
        "title": "Сложение чисел разных знаков"
      },
      {
        "id": "m6_signed_07",
        "title": "Вычитание рациональных чисел"
      },
      {
        "id": "m6_signed_08",
        "title": "Умножение рациональных чисел"
      },
      {
        "id": "m6_signed_09",
        "title": "Деление рациональных чисел"
      },
      {
        "id": "m6_signed_10",
        "title": "Порядок действий с рациональными числами"
      }
    ]
  },
  {
    "id": "m6_algebra",
    "name": "Выражения, формулы и уравнения",
    "items": [
      {
        "id": "m6_algebra_01",
        "title": "Числовые и буквенные выражения"
      },
      {
        "id": "m6_algebra_02",
        "title": "Подстановка в выражение и формулу"
      },
      {
        "id": "m6_algebra_03",
        "title": "Распределительное свойство"
      },
      {
        "id": "m6_algebra_04",
        "title": "Раскрытие скобок"
      },
      {
        "id": "m6_algebra_05",
        "title": "Приведение подобных слагаемых"
      },
      {
        "id": "m6_algebra_06",
        "title": "Неизвестный компонент равенства"
      },
      {
        "id": "m6_algebra_07",
        "title": "Уравнения в несколько действий"
      },
      {
        "id": "m6_algebra_08",
        "title": "Составление уравнения по условию"
      },
      {
        "id": "m6_algebra_09",
        "title": "Проверка корня уравнения"
      }
    ]
  },
  {
    "id": "m6_word",
    "name": "Текстовые задачи и величины",
    "items": [
      {
        "id": "m6_word_01",
        "title": "Перевод единиц измерения"
      },
      {
        "id": "m6_word_02",
        "title": "Задачи на движение"
      },
      {
        "id": "m6_word_03",
        "title": "Задачи на работу и производительность"
      },
      {
        "id": "m6_word_04",
        "title": "Задачи на покупки и стоимость"
      },
      {
        "id": "m6_word_05",
        "title": "Задачи на дроби и проценты"
      },
      {
        "id": "m6_word_06",
        "title": "Задачи с несколькими действиями"
      },
      {
        "id": "m6_word_07",
        "title": "Проверка разумности результата"
      }
    ]
  },
  {
    "id": "m6_geometry",
    "name": "Наглядная геометрия",
    "items": [
      {
        "id": "m6_geometry_01",
        "title": "Отрезки, лучи и прямые"
      },
      {
        "id": "m6_geometry_02",
        "title": "Параллельные и перпендикулярные прямые"
      },
      {
        "id": "m6_geometry_03",
        "title": "Углы и их измерение"
      },
      {
        "id": "m6_geometry_04",
        "title": "Треугольники и многоугольники"
      },
      {
        "id": "m6_geometry_05",
        "title": "Периметр и площадь"
      },
      {
        "id": "m6_geometry_06",
        "title": "Окружность, круг, радиус и диаметр"
      },
      {
        "id": "m6_geometry_07",
        "title": "Длина окружности"
      },
      {
        "id": "m6_geometry_08",
        "title": "Площадь круга"
      },
      {
        "id": "m6_geometry_09",
        "title": "Осевая и центральная симметрия"
      },
      {
        "id": "m6_geometry_10",
        "title": "Координатная плоскость"
      },
      {
        "id": "m6_geometry_11",
        "title": "Прямоугольный параллелепипед, куб, объём"
      },
      {
        "id": "m6_geometry_12",
        "title": "Развёртки пространственных фигур"
      }
    ]
  },
  {
    "id": "m6_data",
    "name": "Данные и математическая грамотность",
    "items": [
      {
        "id": "m6_data_01",
        "title": "Чтение таблиц"
      },
      {
        "id": "m6_data_02",
        "title": "Столбчатые диаграммы"
      },
      {
        "id": "m6_data_03",
        "title": "Круговые диаграммы"
      },
      {
        "id": "m6_data_04",
        "title": "Построение диаграмм"
      },
      {
        "id": "m6_data_05",
        "title": "Среднее арифметическое"
      },
      {
        "id": "m6_data_06",
        "title": "Чтение графиков зависимостей"
      },
      {
        "id": "m6_data_07",
        "title": "Перебор вариантов и логические задачи"
      }
    ]
  }
];
const opts={root,slug:studentId,name:studentName,program,profile:'school-math',grade:'6 класс',composition:'cartographer'};
const write=(file,data)=>fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n');
function run(args){const r=spawnSync(process.execPath,args,{cwd:root,stdio:'inherit'});if(r.status!==0)throw Error('Failed: '+args.join(' '));}
if(fs.existsSync(path.join(dir,'student-contract.json'))||fs.existsSync(path.join(dir,'site')))throw Error('Existing cabinet: refusing to replace it');
const original=fs.existsSync(dir),beforeRoster=fs.readFileSync(roster),beforeBaseline=fs.readFileSync(baseline);
const staging=fs.mkdtempSync(path.join(root,'.agnia-provision-')),backup=path.join(staging,'original');
try{
 if(original)fs.renameSync(dir,backup);
 console.log(JSON.stringify(createStudent({...opts,dryRun:true}),null,2));
 createStudent(opts);
 if(original)for(const e of fs.readdirSync(backup)){const dest=path.join(dir,e);if(fs.existsSync(dest))throw Error('Material collision: '+e);fs.cpSync(path.join(backup,e),dest,{recursive:true,errorOnExist:true,force:false});}
 const site=path.join(dir,'site'),data=path.join(site,'data'),contractFile=path.join(dir,'student-contract.json');
 const contract=JSON.parse(fs.readFileSync(contractFile,'utf8'));
 write(path.join(data,'competency-catalog.json'),{version:1,studentId,studentName,program,groups});
 write(path.join(data,'mastery-state.json'),{version:1,studentId,updated:'2026-12-10',levels:{}});
 contract.competencies={catalog:'site/data/competency-catalog.json',mastery:'site/data/mastery-state.json'};
 write(contractFile,contract);
 // The scaffold's placeholder catalog and mastery files are superseded by canonical JSON.
 fs.unlinkSync(path.join(site,'competency-map-data.js'));fs.unlinkSync(path.join(site,'mastery-authority.js'));
 const index=path.join(site,'index.html');
 let html=fs.readFileSync(index,'utf8');
 html=html.replace(/Каркас Student Platform v2 создан автоматически;[^<]+/,'Персональная карта школьной программы. Выберите сектор или навык, чтобы увидеть его статус.');
 html=html.replace(/<aside class="la-hero-note">[\s\S]*?<\/aside>/,'');
 html=html.replace(/<section class="la-summary"[\s\S]*?<\/section>/,'');
 html=html.replace(/<section class="la-map-section" id="map">[\s\S]*?<\/section>/,'<section class="la-map-section" id="map"><header class="la-section-head"><div><h2>Программа 6 класса</h2><p>Оценки освоения будут появляться по результатам диагностики и проверочных заданий.</p></div></header><div id="curriculumFallback"><p>Круговая карта загружается. Список тем доступен ниже.</p></div></section>');
 html=html.replace(/<section class="la-notes">[\s\S]*?<\/section>/,'<section class="la-notes" id="materials"><div><h2>Учебные материалы</h2></div><p>10.12.26 · Пропорции, прямая и обратная пропорциональность — <a href="../pdf_docs/10.12.26.pdf">PDF</a> · <a href="../tex_docs/10.12.26.tex">TeX</a>.</p><p>Материал имеется в репозитории; оценка освоения пока не подтверждена.</p></section>');
 html=html.replace('data-atlas-learning-coverage data-contract=','data-atlas-learning-coverage data-heatmap-version="2" data-legacy-map="#map" data-contract=');
 html=html.replace('</body>','<script type="module" src="curriculum-fallback.js"></script>\n</body>');
 // Strip trailing horizontal whitespace introduced when removing scaffold blocks.
 fs.writeFileSync(index,html.replace(/[ \t]+$/gm,''));
 fs.writeFileSync(path.join(site,'curriculum-fallback.js'),`// Read the same canonical catalog for a textual fallback; never write mastery.
const host=document.getElementById('curriculumFallback');
try {
 const response=await fetch('./data/competency-catalog.json');
 if(!response.ok)throw Error('HTTP '+response.status);
 const catalog=await response.json();
 const list=document.createElement('ul');
 for(const g of catalog.groups){const li=document.createElement('li'),d=document.createElement('details'),s=document.createElement('summary'),ul=document.createElement('ul');s.textContent=g.name;for(const i of g.items){const skill=document.createElement('li');skill.textContent=i.title;ul.append(skill);}d.append(s,ul);li.append(d);list.append(li);}
 host.replaceChildren(list);
} catch(error){host.textContent='Каталог временно недоступен.';console.error(error);}
`);
 run(['scripts/student.mjs','validate',studentId]);
 run(['scripts/student.mjs','audit']);
 run(['scripts/sync-learning-coverage.mjs']);
 fs.rmSync(staging,{recursive:true,force:true});
 console.log('Provisioned '+studentId+' with '+groups.reduce((n,g)=>n+g.items.length,0)+' competencies.');
}catch(error){
 fs.rmSync(dir,{recursive:true,force:true});
 if(original&&fs.existsSync(backup))fs.renameSync(backup,dir);
 fs.writeFileSync(roster,beforeRoster);fs.writeFileSync(baseline,beforeBaseline);
 fs.rmSync(staging,{recursive:true,force:true});
 throw error;
}

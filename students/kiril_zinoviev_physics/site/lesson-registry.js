export const RECENT_LIMIT=3;
export const ARCHIVE_PAGE_SIZE=10;

const MONTHS_GENITIVE=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];

export const LESSONS=[
  {
  "date": "2026-12-27",
  "ktpRefs": [],
  "href": "27.12.26.html",
  "title": "Сила Архимеда",
  "navTitle": "Сила Архимеда",
  "navSubtitle": "Сила Архимеда",
  "summary": "Сила Архимеда",
  "topics": [
    "Сила Архимеда"
  ],
  "outcomes": [
    {
      "competencyId": "archimedes_01",
      "evidenceAnchor": "lesson-pdf",
      "relation": "practiced"
    },
    {
      "competencyId": "archimedes_05",
      "evidenceAnchor": "lesson-pdf",
      "relation": "practiced"
    }
  ],
  "materials": {
    "html": "27.12.26.html",
    "pdf": "../pdf_docs/27.12.26.pdf",
    "tex": "../tex_docs/27.12.26.tex"
  }
},
{
    "date": "2026-09-27",
    "ktpRefs": [],
    "href": "27.09.26.html",
    "title": "Равномерное движение: единицы, размерности и графики",
    "navTitle": "Равномерное движение: единицы, размерности и графики",
    "summary": "Кирилл Зиновьев · физика 7 класс · равномерное движение, единицы, размерности и графики",
    "topics": [],
    "outcomes": [],
    "materials": {
      "html": "27.09.26.html",
      "pdf": "../pdf_docs/27.09.26.pdf",
      "tex": "../tex_docs/27.09.26.tex",
      "lab": "27.09.26-lab.html"
    }
  },
  {
    "date": "2026-09-20",
    "ktpRefs": [],
    "href": "20.09.26.html",
    "title": "Средняя скорость на нескольких участках пути",
    "navTitle": "Средняя скорость на нескольких участках пути",
    "summary": "Кирилл Зиновьев · физика 7 класс · средняя скорость на нескольких участках пути",
    "topics": [],
    "outcomes": [],
    "materials": {
      "html": "20.09.26.html",
      "pdf": "../pdf_docs/20.09.26.pdf",
      "tex": "../tex_docs/20.09.26.tex",
      "lab": "20.09.26-lab.html"
    }
  }
];

export function compareLessonsNewestFirst(left,right){return right.date.localeCompare(left.date);}
export function sortedLessons(lessons=LESSONS){return [...lessons].sort(compareLessonsNewestFirst);}
export function getLatestLesson(lessons=LESSONS){return sortedLessons(lessons)[0]||null;}
export function getLessonByDate(date,lessons=LESSONS){return lessons.find(item=>item.date===date)||null;}
export function getRecentLessons(lessons=LESSONS,limit=RECENT_LIMIT){return sortedLessons(lessons).slice(0,Math.max(0,limit));}
export function getArchiveLessons(lessons=LESSONS,limit=RECENT_LIMIT){return sortedLessons(lessons).slice(Math.max(0,limit));}
export function paginateArchive(lessons=LESSONS,pageIndex=0,pageSize=ARCHIVE_PAGE_SIZE){const archive=getArchiveLessons(lessons);const safeSize=Math.max(1,Number(pageSize)||ARCHIVE_PAGE_SIZE);const pageCount=Math.max(1,Math.ceil(archive.length/safeSize));const safeIndex=Math.max(0,Math.min(pageCount-1,Number(pageIndex)||0));const start=safeIndex*safeSize;return {items:archive.slice(start,start+safeSize),pageIndex:safeIndex,pageCount,total:archive.length};}
function parseIsoDate(isoDate){const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate));if(!match)throw new Error('Invalid lesson date: '+isoDate);const year=Number(match[1]),month=Number(match[2]),day=Number(match[3]);if(month<1||month>12||day<1||day>31)throw new Error('Invalid lesson date: '+isoDate);return {year,month,day};}
export function formatShortDate(isoDate){const {month,day}=parseIsoDate(isoDate);return String(day).padStart(2,'0')+'.'+String(month).padStart(2,'0');}
export function formatLongDateRu(isoDate){const {year,month,day}=parseIsoDate(isoDate);return day+' '+MONTHS_GENITIVE[month-1]+' '+year;}
export function validateLessonRegistry(lessons=LESSONS){if(!Array.isArray(lessons)||lessons.length===0)throw new Error('Lesson registry is empty');const dates=new Set(),hrefs=new Set();let previousDate=null;lessons.forEach((lesson,index)=>{parseIsoDate(lesson.date);if(!lesson.href||!lesson.title||!lesson.navTitle)throw new Error('Lesson '+index+' is incomplete');if(typeof lesson.summary!=='string'||!Array.isArray(lesson.topics)||!Array.isArray(lesson.outcomes))throw new Error('Lesson '+index+' has invalid metadata shape');if(!lesson.materials||typeof lesson.materials!=='object')throw new Error('Lesson '+index+' requires materials metadata');if(dates.has(lesson.date))throw new Error('Duplicate lesson date: '+lesson.date);if(hrefs.has(lesson.href))throw new Error('Duplicate lesson href: '+lesson.href);if(previousDate!==null&&lesson.date>previousDate)throw new Error('Lesson registry must be sorted newest-first');dates.add(lesson.date);hrefs.add(lesson.href);previousDate=lesson.date;});return {count:lessons.length,latest:lessons[0].href};}

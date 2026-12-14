// Evidence for a human decision only. A selected error list cannot stand in
// for the full worksheet. Never extract grades, names or answer text here.
function compact(value){
  return value.replace(/−/g,'-').replace(/\{,\}/g,',')
    .replace(/(уравнение|выражение|неравенство)\s*:/giu,'$1')
    .replace(/\\(?:left|right|displaystyle|qquad|quad)\b/g,'')
    .replace(/\\[dt]frac\b/g,'\\frac').replace(/\\frac\s*(\d)\s*(\d)/g,'\\frac{$1}{$2}')
    .replace(/[\s$]|\\[()[\],!;]/gu,'').replace(/[.;]+$/,'');
}

export function evidence(text,entries,{chemistry=false,date}={}){
  const sections=text.replace(/(?<!\\)%.*/g,'')
    .replace(/\\(?:task|tasktitle|taskhead|taskheading|reviewtitle|problem)\{(\d{1,3})\}/g,'Задание $1 ')
    .replace(/№\\,/g,'№ ').split(/(?:Задание|Задача)\s*(?:№\s*)?(\d{1,3})(?![\dа-яa-z])/iu);
  const conditions=new Map(),seen=new Set();
  for(let n=1;n<sections.length;n+=2){
    const number=Number(sections[n]);
    const part=sections[n+1].slice(0,4000).split(/Ваше? решение|Ваш ответ|Решение ученика|Задача на закрепление|\\practice\b/iu)[0];
    const cue=/(?:Текст задания|Условие)[.}:\s]*/iu.exec(part);
    if(!cue)continue;
    if(seen.has(number)){conditions.delete(number);continue;}
    seen.add(number);
    const value=compact(part.slice(cue.index+cue[0].length).split(/\\(?:block|subsection|textbf|field|parthead|rubric|smalllabel|smallheading|topic|reviewhead|reviewline|rub|sub|reviewpart|reviewlabel|tagline|subpart|subhead)\b/)[0]);
    if(value.length>=9)conditions.set(number,value);
  }
  const hits=[];
  for(const entry of entries){
    if(chemistry&&entry.subject!=='chemistry'||date&&entry.lesson.slice(0,10)>date)continue;
    const matches=new Map();
    for(const task of entry.tasks){
      if(task.stream!=='exercise'||task.part!==0||!conditions.has(task.number))continue;
      // The same number on several practice days has no unique coordinate.
      matches.set(task.number,!matches.has(task.number)&&compact(task.statement)===conditions.get(task.number));
    }
    const numbers=[...matches].filter(([,ok])=>ok).map(([number])=>number);
    if(numbers.length)hits.push({lesson:entry.lesson,numbers});
  }
  hits.sort((a,b)=>b.numbers.length-a.numbers.length||a.lesson.localeCompare(b.lesson));
  return {conditions:seen.size,candidates:hits.slice(0,5),matches:hits.length};
}
export function suggestions(text,entries){
  return evidence(text,entries).candidates;
}

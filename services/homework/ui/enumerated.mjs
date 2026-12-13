// Parse only the supported single-day layout. Never expand or run TeX.
function expect(value){if(!value)throw Error('layout');}
export function reciprocalPlots(picture){
  const axes=[...picture.matchAll(/\\begin\{axis\}\[([^\]]+)\]([\s\S]*?)\\end\{axis\}/g)];
  expect(axes.length>0&&axes.length<=6);
  const rest=picture.replace(/\\begin\{axis\}\[[^\]]+\][\s\S]*?\\end\{axis\}/g,'').replace(/\s/g,'');
  expect(rest==='\\begin{center}\\begin{tikzpicture}\\end{tikzpicture}\\end{center}');
  return axes.map(([,options,body],i)=>{
    const opts=options.replace(/\s/g,'').split(',');
    expect(['xmin=-3','xmax=3','ymin=-3','ymax=3','title={'+(i+1)+'}'].every(k=>opts.includes(k)));
    const curve=/\\addplot\[[^\]]*?domain=(-?(?:\d+(?:\.\d+)?|\.\d+)):(-?(?:\d+(?:\.\d+)?|\.\d+))[^\]]*\]\{(-?\d+\/(?:x|\(\d+\*x\)))\};/g;
    const plots=[...body.matchAll(curve)];
    expect(plots.length===2&&!body.replace(curve,'').trim()&&plots[0][3]===plots[1][3]);
    const [num,den]=plots[0][3].split('/');
    const k=Number(num)/(den==='x'?1:Number(den.slice(1,-3)));
    expect(Number.isFinite(k)&&Math.abs(k)>0&&Math.abs(k)<9);
    const edge=Math.abs(k)/3;
    expect(plots.some(p=>Math.abs(+p[1]-edge)<0.0001&&+p[2]===3)&&
      plots.some(p=>+p[1]===-3&&Math.abs(+p[2]+edge)<0.0001));
    return k;
  });
}
export function enumerated(training){
  expect(training.length<=100000);
  expect(!/\\(?:input|include|href|url|footnote|label|newcommand|item|setcounter|includegraphics|daytitle)\b|ответы|комментарий преподавателя|самопроверка|путь\s*[БВBC]|\d\d\.\d\d\.\d\d/iu.test(training));
  const rows=[];
  let text=training.trim().replace(/^Тренировочный блок\}\s*\\textit\{Путь\s+[АA]\.[^{}]*\}/iu,'').trim();
  expect(text!==training.trim());
  let inside=false,count=0;
  while(text){
    let m;
    if(!inside&&(m=/^\\begin\{enumerate\}(?:\[start=(\d+)\])?/.exec(text))){
      expect((m[1]??'1')===String(rows.length+1));
      inside=true;count=0;
    }else if(inside&&(m=/^\\end\{enumerate\}/.exec(text))){
      expect(count>0);inside=false;
    }else if(!inside&&(m=/^(?:\\(?:clearpage|newpage)\b|\\(?:sect|topic)\{Тренировочный блок \(продолжение\)\}|\\subsection\*?\{[^{}]*уровень[^{}]*\})/iu.exec(text))){
      count=0; // A detached plot must follow its list directly.
    }else if(!inside&&(m=/^\\begin\{center\}\s*\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}\s*\\end\{center\}/.exec(text))){
      expect(count===1&&/график/iu.test(rows.at(-1))&&!rows.at(-1).includes('\\begin{tikzpicture}'));
      reciprocalPlots(m[0]);
      rows[rows.length-1]+='\n'+m[0];
    }else if(inside&&text.startsWith('\\task{')){
      let end=6,depth=1;
      for(;depth&&end<text.length;end++){
        if(text[end]==='\\'){end++;continue;}
        if(text[end]==='{')depth++;
        if(text[end]==='}')depth--;
      }
      const body=text.slice(6,end-1).trim();
      expect(!depth&&body&&!/\\(?:task|sect|subsection|clearpage)\b|\\(?:begin|end)\{(?:enumerate|tikzpicture)\}/.test(body));
      rows.push(body);count++;
      text=text.slice(end).trimStart();continue;
    }else throw Error('layout');
    text=text.slice(m[0].length).trimStart();
  }
  expect(!inside&&rows.length);
  return rows;
}

// Both ingestion and live reconciliation compare the same exact task bodies,
// including any detached figure. The user's solutions are never inferred.
export function listedChecklist(raw){
  const source=raw.replace(/(?<!\\)%.*/g,'');
  const text=source.split('\\begin{document}')[1]?.split('\\end{document}')[0];
  if(!text)return;
  const start=/тренировочный блок/iu.exec(text);
  if(!start)return;
  const block=text.slice(start.index);
  const end=/^\s*(?:\\[a-z]+\*?\{[^\n]{0,40})?ответы(?:\s|\}|$)/imu.exec(block);
  const training=block.slice(0,end?.index);
  if(!/\\begin\{enumerate\}/.test(training)||!/\\task\{/.test(training))return;
  expect(end&&/\\newcommand\{\\task\}\[1\]\{\s*\\item\s*#1\s*\}/.test(source.split('\\begin{document}')[0]));
  const names={математика:'math',физика:'physics',химия:'chemistry'};
  const title=text.slice(0,2000).toLowerCase();
  const subjects=Object.keys(names).filter(k=>title.includes(k));
  expect(subjects.length===1&&/чек[-‑ ]лист/u.test(title));
  const rows=enumerated(training);
  const count=training.split('\\begin{enumerate}')[0].match(/(\d+)\s+(?:задани|задач|упражн)/iu);
  expect(rows.length===(count?Number(count[1]):10));
  const tasks=rows.map((statement,i)=>({stream:'exercise',number:i+1,part:0,statement,obligation:null}));
  return {teacherKey:null,timezone:null,hasFigures:training.includes('\\begin{tikzpicture}'),
    plan:{version:1,studentKey:null,checklistId:null,subject:names[subjects[0]],mode:'A',
      days:[{exercises:tasks.length,formulas:0,parts:[]}]},blocks:[{tasks}]};
}

import {plots} from './plots.mjs';
import katex from 'katex';

// Never insert raw worksheet markup. Only KaTeX constructs MathML nodes.
const segments=/\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)|(?<!\\)\$((?:\\.|[^$\\])+?)\$/g;
function inline(parent,text){
  let start=0;
  for(const m of text.matchAll(segments)){
    parent.append(text.slice(start,m.index));
    const formula=m[1]??m[2]??m[3]??m[4];
    const span=document.createElement('span');
    const display=m[1]!=null||m[2]!=null;
    span.className=display?'equation block':'equation';
    try{
      katex.render(formula,span,{output:'mathml',displayMode:display,trust:false,
        throwOnError:true,strict:'ignore',maxExpand:500,maxSize:12,
        macros:{'\\tg':'\\tan','\\ctg':'\\cot','\\vct':'\\vec{#1}','\\vect':'\\vec{#1}',
          '\\unit':'\\,\\text{#1}','\\kmh':'\\,\\text{км/ч}','\\kg':'\\,\\text{кг}'}});
      span.querySelector('annotation')?.remove();
    }catch{
      span.textContent=formula;
      span.title='Исходная запись формулы';
    }
    parent.append(span);
    start=m.index+m[0].length;
  }
  parent.append(text.slice(start));
}

function table(parent,body){
  const grid=document.createElement('table');
  for(const line of body.replace(/\\(?:toprule|midrule|bottomrule|hline)\b/g,'').split('\\\\')){
    if(!line.trim())continue;
    const row=grid.insertRow();
    for(const cell of line.split('&'))inline(row.insertCell(),cell.trim().replace(/(\d)\\,(?=\d)/g,'$1 ').replace(/(\d)--(?=\d)/g,'$1–'));
  }
  parent.append(grid);
}
export function statement(source){
  const p=document.createElement('div');
  p.className='statement';
  const graph=source.match(/\\begin\{center\}\s*\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}\s*\\end\{center\}\s*$/);
  let visual;
  if(graph){
    try{visual=plots(graph[0]);}catch{visual=document.createTextNode('Рисунок см. в исходном чек-листе.');}
    source=source.slice(0,graph.index).trimEnd();
  }
  const text=source.replace(/^\\task\{\d+\}\{(.*)\}\s*$/m,'$1')
    .replace(/\\(?:begin|end)\{center\}/g,'').replace(/\\(?:textbf|emph)\{([^{}]*)\}/g,'$1')
    .replace(/\\hist\{([^{}]+)\}\{[^{}]*\}\{([^{}]+)\}\{([^{}]+)\}/g,(raw,bars,ticks,label)=>{
      const x=ticks.split(',').map(s=>s.split('/')[1]),y=bars.split(',').map(s=>s.split('/')[1]);
      if(x.length!==y.length+1)return raw;
      return '\\begin{tabular}{lr}'+label+'&'+y.map((_,i)=>x[i]+'–'+x[i+1]).join('&')+'\\\\Частота&'+y.join('&')+'\\end{tabular}';
    });
  let start=0;
  for(const m of text.matchAll(/\\begin\{tabular\}\{[^{}]*\}([\s\S]*?)\\end\{tabular\}/g)){
    inline(p,text.slice(start,m.index));
    table(p,m[1]);
    start=m.index+m[0].length;
  }
  inline(p,text.slice(start));
  if(visual)p.append(visual);
  return p;
}

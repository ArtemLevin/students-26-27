import test from 'node:test';
import assert from 'node:assert/strict';
import {describe,decode,marker} from '../materials.mjs';
import {reciprocalPlots} from '../ui/enumerated.mjs';
import {update} from '../ui/live.mjs';
import {match} from '../folders.mjs';
import {parseMarker} from '../materials.mjs';
import {sourceDate} from '../operations.mjs';

const path='students/demo/tex_docs/13.12.26.tex';
const pic=String.raw`\begin{center}\begin{tikzpicture}
\begin{axis}[xmin=-3,xmax=3,ymin=-3,ymax=3,title={1}]
\addplot[domain=.666667:3]{-2/x};\addplot[domain=-3:-.666667]{-2/x};
\end{axis}\end{tikzpicture}\end{center}`;
const tex=String.raw`\newcommand{\task}[1]{\item #1}
\begin{document}
Математика. Чек-лист
\sect{Тренировочный блок}
\textit{Путь А. 3 задания.}
\begin{enumerate}
\task{Найдите $x^{2}$.
\begin{center}\begin{tabular}{lr}A&2\\B&1\end{tabular}\end{center}}
\end{enumerate}
\clearpage
\sect{Тренировочный блок (продолжение)}
\subsection*{Сложный уровень}
\begin{enumerate}[start=2]
\task{Выберите график.}
\end{enumerate}
${pic}
\begin{enumerate}[start=3]
\task{Найдите $20\%$ от $35$.}
\end{enumerate}
\sect{Ответы}
СЕКРЕТ
\end{document}
`;
const parse=t=>decode(describe(path),Buffer.from(t));
test('continued lists keep tables, nested groups and detached plots on their original items',()=>{
  const d=parse(tex),tasks=d.value.blocks[0].tasks;
  assert.equal(d.value.hasFigures,true);
  assert.deepEqual(tasks.map(t=>t.number),[1,2,3]);
  assert.match(tasks[0].statement,/tabular/);
  assert.equal(tasks[1].statement,'Выберите график.\n'+pic);
  assert.deepEqual(reciprocalPlots(pic),[-2]);
  assert.equal(tasks[2].statement,'Найдите $20\\%$ от $35$.');
  assert.doesNotMatch(JSON.stringify(d),/СЕКРЕТ|уровень/);
  const meta={format:'haos-material-1',type:'checklist',assignmentId:'demo/2026-12-13',input:d.value};
  assert.deepEqual(parse(tex+marker(meta)),d);
  assert.throws(()=>parse(tex.replace('35','36')+marker(meta)));
});
test('reject gaps, malformed groups, ambiguous plots, wrong macros and extra prose',()=>{
  for(const [before,after] of [['start=2','start=3'],['start=3','start=2'],['start=2','start=1'],
    ['3 задания','4 задания'],['35$.}','35$.'],['-2/x','2/x'],['\\item #1','hello'],
    ['Путь А','Путь Б'],['Выберите график','Пример'],['\\clearpage','Комментарий']]){
    assert.ok(tex.includes(before));
    assert.throws(()=>parse(tex.replace(before,after)),before);
  }
});
test('a later unmarked checklist is reconciled against the exact published JSON',async()=>{
  const d=parse(tex);
  const tree={truncated:false,tree:[{type:'blob',path,sha:'a'},{type:'blob',path:d.path,sha:'b'}]};
  const data=await update({works:[],versions:{},materials:[]},match,key=>key==='a'?tex:JSON.stringify(d.value),
    tree,{describe,parseMarker,sourceDate,now:Date.parse('2026-12-14')});
  assert.equal(data.materials[0].state,'linked');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {exercises,preview} from './import-legacy.mjs';

const file=(path,text)=>({path,bytes:Buffer.from('\\begin{document}\n'+text+'\n\\end{document}')});
const problem='Два велосипедиста проехали 25 километров за 3 часа по ровной дороге без остановок с одинаковой скоростью.';
const list='Чек-лист. Модели движения\nТренировочный блок\n\\begin{enumerate}\\item '+problem+'\\end{enumerate}';
const source=file('tex_docs/01.10.26.tex',list);
const review=t=>file('review_docs/03.10.26.tex',t);

test('continue after self-check, exclude keys and unrelated examples',()=>{
  const text=list+String.raw`
\subsection*{Самопроверка перед ответом}
\begin{enumerate}\item Проверка\end{enumerate}
\section*{Тренировочный блок (продолжение)}
\begin{enumerate}[start=2]\item Задача\end{enumerate}
\maintitle{Ответы}
\begin{enumerate}[resume]\item 42\end{enumerate}`;
  assert.deepEqual(exercises(text),[problem,'Задача']);
});
test('numbered macros, missing ordinals and resets',()=>{
  const t='Тренировочный блок\n\\task{1}{A}\\vectask{2}{B}';
  assert.equal(exercises(t).length,2);
  assert.deepEqual(exercises(t.replace('{2}','{3}')),[]);
  assert.deepEqual(exercises(list+list),[]);
  assert.deepEqual(exercises(list.replace('\\item','\\item[a]')),[]);
  assert.deepEqual(exercises(list.replace('{enumerate}','{enumerate}[label=\\alph*)]')),[]);
});
test('content links only to an earlier distinct source and never becomes a grade',()=>{
  const r=review(problem+'\\hyperref[task:1]{1} & текст');
  const a=preview([source,r,source]);
  assert.deepEqual(a,preview([source,r,source]));
  assert.equal(a.records[2].status,'duplicate');
  assert.equal(a.records[1].state,'verify');
  assert.deepEqual(a.records[1].mentions,[1]);
  assert.equal(a.records[1].reported,null);
  assert.ok(!JSON.stringify(a).includes(problem));
  assert.equal(preview([r]).records[0].state,'unlinked');
  assert.equal(preview([{...source,path:'tex_docs/03.10.26.tex'},r]).records[1].state,'unlinked');
});
test('explicit citation requires checking totals and missing evidence',()=>{
  const r=review('Из чек-листа «Модели движения» от 1 октября 2026 г.\nПредставлено решений & 1 из 2');
  const row=preview([source,r]).records[1];
  assert.equal(row.state,'conflict');
  assert.equal(row.candidates[0].cited,true);
  assert.deepEqual(row.reported,{presented:1,total:2});
  assert.equal(preview([review('Официальный ключ к ним отсутствует')]).records[0].status,'missing-key');
});
test('comments, PDF and shared templates cannot create evidence',()=>{
  const rows=preview([source,file('tex_docs/02.10.26.tex',list+' '),review(problem),
    review('% '+problem),{path:'pdf_docs/a.pdf',bytes:Buffer.from('abc')}]).records;
  assert.equal(rows[2].state,'unlinked');
  assert.equal(rows[3].state,'unlinked');
  assert.equal(rows[4].status,'unsupported');
});

test('nested lists count parents only, separate days retain their local numbers',()=>{
  const text=String.raw`Чек-лист
Тренировочный блок
\subsection*{01.10.2026}
\begin{enumerate}\item A \begin{enumerate}\item a\item b\end{enumerate}\end{enumerate}
\subsection*{02.10.2026}
\begin{enumerate}\item B\end{enumerate}`;
  const items=preview([file('tex_docs/01.10.26.tex',text)]).records[0].items;
  assert.deepEqual(items.map(i=>[i.day,i.number,i.ordinal]),[['01.10',1,1],['02.10',1,2]]);
});
test('separate formula and practice lists can share a date',()=>{
  const t=String.raw`Чек-лист
Ежедневная тренировка формул
\subsection*{02.10 · Формулы · 1 задание}
\begin{enumerate}\item A\end{enumerate}
\subsection*{02.10 · Упражнения · 1 задание}
\begin{enumerate}\item B\end{enumerate}`;
  assert.deepEqual(preview([file('tex_docs/x.tex',t)]).records[0].items.map(i=>i.stream),['формулы','упражнения']);
});
test('theory and undated list resets do not become assignments',()=>{
  for(const t of ['Чек-лист. Памятка',list+list]){
    assert.equal(preview([file('tex_docs/x.tex',t)]).records[0].status,'manual');
  }
});

test('same-day candidates require two distinct full expressions and stay unapproved',()=>{
  const a='(x+2)(x-1)(x+3)=17',b='(y-3)(y-5)(y+7)=24';
  const check=(left,right)=>file('tex_docs/03.10.26.tex',list.replace(problem,left+'\\item '+right));
  const result=(q,t)=>preview([q,review(t)]).records[1];
  assert.equal(result(check(a,b),a).state,'unlinked');
  assert.equal(result(check(a,a),a+a).state,'unlinked');
  const row=result(check(a,b),a+' и '+b);
  assert.equal(row.state,'verify');
  assert.deepEqual(row.candidates[0].exact,[1,2]);
});

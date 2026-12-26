import test from 'node:test';
import assert from 'node:assert/strict';
import {compact,attach} from './checklist.mjs';
import {parseMarker} from '../services/homework/materials.mjs';

const body=String.raw`\documentclass{article}
\begin{document}
\section*{Тренировочный блок}
\begin{enumerate}
\item Найдите $2+1$.
\end{enumerate}
\clearpage
\section*{Ответы}
1) 3
\end{document}
`;
const build=(s,n=1,policy='unknown')=>attach(s,'student/2026-12-17','math',n,policy);
test('preserves speakers, empty turns, negations, and corrections',()=>{
  assert.equal(compact('[П] Не 2. [У] [П] Минус 2.\r\n'),'П Не 2.\nУ\nП Минус 2.\r\n');
  for(const s of ['[П] А\nУ Б','свободный текст','[П] Число\n[У] 5'])assert.equal(compact(s),s);
});
test('retains the document and does not infer obligation',()=>{
  const text=build(body);
  assert.ok(text.startsWith(body));
  assert.equal(parseMarker(text).input.blocks[0].tasks[0].obligation,null);
  assert.equal(parseMarker(build(body,1,'required')).input.blocks[0].tasks[0].obligation,'required');
  assert.throws(()=>build(text));
});
test('rejects inconsistent counts, unsupported layouts and invalid dates',()=>{
  assert.throws(()=>build(body,2));
  for(const insert of ['[A] текст','\\includegraphics{x}','\\item второй','A\nB','A % скрытый']){
    assert.throws(()=>build(body.replace('Найдите',insert)));
  }
  assert.throws(()=>attach(body,'student/2026-02-29','math',1,'optional'));
});

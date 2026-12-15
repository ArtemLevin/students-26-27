import test from 'node:test';
import assert from 'node:assert/strict';
import {notation,normalizeUnits,mathOptions} from '../portable/notation.mjs';

test('worksheet notation preserves values and handles different macro arities',()=>{
  const t=String.raw;
  assert.equal(normalizeUnits(t`2\unit{м/с$^2$}`),t`2\unit{м/с}^{2}`);
  assert.equal(normalizeUnits(t`5\siunit{м\textsuperscript{3}}`),t`5\siunit{м}^{3}`);
  assert.equal(notation(t`\pct{7,5}+12\pct`),t`7,5\pct+12\pct`);
  assert.equal(notation(t`\vect{D}{B}+\vect{AC}`),t`\vect{DB}+\vect{AC}`);
  assert.equal(notation(t`45\dd+\dd x`),t`45^{\circ}+\dd x`);
  const options=mathOptions(false);
  assert.equal(options.macros['\\vv'],t`\overrightarrow{#1}`);
  assert.equal(options.trust,false);
  assert.notEqual(options.macros,mathOptions(false).macros);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {scanCss,scanHtml,scanLesson,assertLessonMathmlCss} from './mathml-css-guard.mjs';

test('reported regression: display:block collapses native math layout',()=>{
  const bad='.eq math{font-size:1.3rem;display:block;width:max-content;max-width:none}';
  assert.equal(scanCss(bad).length,1);
  assert.equal(scanCss('.eq{overflow-x:auto}.eq math{font-size:1.3rem;math-style:normal}').length,0);
});
test('responsive, inline, structural, and specificity-sensitive display declarations',()=>{
  for(const value of ['block','inline-block','inline','flex','grid','contents','initial','unset','inherit','inline-flex']){
    assert.equal(scanCss('@media(max-width:720px){.eq math {display:'+value+' !important}}').length,1,value);
  }
  for(const value of ['math','inline math','block math','none','revert','revert-layer']){
    assert.equal(scanCss('math {display:'+value+'}').length,0,value);
  }
  assert.equal(scanCss('math > mfrac{display:flex}').length,1);
  assert.equal(scanCss('math *{display:block}').length,1);
  assert.equal(scanCss('math{display:block!important;display:math}').length,1);
  assert.equal(scanCss('math{display:block;display:block math}').length,0);
  assert.equal(scanCss('.math{display:block} math + p{display:block} div:not(math){display:flex}').length,0);
  assert.equal(scanHtml('<script>const text="<math style=display:block>";</script><math style="display:block"><mi>x</mi></math>').length,1);
});
test('publication guard follows local stylesheet and CSS import chain',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'mathml-guard-'));
  try{
    fs.mkdirSync(path.join(root,'site'));
    fs.writeFileSync(path.join(root,'site','lesson.html'),'<link href="theme.css?v=1" rel="stylesheet"><math><mi>x</mi></math>');
    fs.writeFileSync(path.join(root,'site','theme.css'),'@import "nested.css";');
    fs.writeFileSync(path.join(root,'site','nested.css'),'math {display:grid}');
    assert.equal(scanLesson(root,'site/lesson.html')[0].file,'site/nested.css');
    assert.throws(()=>assertLessonMathmlCss(root,'site/lesson.html'),/MathML CSS guard/);
    fs.writeFileSync(path.join(root,'site','nested.css'),'math {display:math}');
    assert.doesNotThrow(()=>assertLessonMathmlCss(root,'site/lesson.html'));
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('class-only selector on a native MathML root is a conflict',()=>{
  assert.equal(scanHtml('<style>.math{display:block}</style><math class="math"><mi>x</mi></math>').length,1);
  assert.equal(scanHtml('<style>.math{display:block}</style><div class="math"><math><mi>x</mi></math></div>').length,0);
  assert.equal(scanHtml('<style>div.math{display:block}</style><math class="math"><mi>x</mi></math>').length,0);
  assert.equal(scanHtml('<style>.math{display:block math}</style><math class="math"><mi>x</mi></math>').length,0);
  assert.equal(scanCss('@import "theme.css"; math{display:block}').length,1);
});

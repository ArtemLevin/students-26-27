import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const ctx=vm.createContext({});vm.runInContext(read('math-notation.js'),ctx);const {markup}=ctx.AnnaMath;
test('structural powers, nested fractions, roots and unary precedence',()=>{assert.match(markup('2^(7/2)'),/<msup><mn>2<\/mn><mfrac>/);assert.match(markup('¹²√2'),/<mroot><mn>2<\/mn><mn>12<\/mn><\/mroot>/);assert.match(markup('-x^2'),/<mo>−<\/mo><msup><mi>x<\/mi><mn>2<\/mn><\/msup>/);assert.match(markup('2^-3'),/<msup><mn>2<\/mn><mrow><mo>−<\/mo><mn>3<\/mn>/);assert.throws(()=>markup('x@2'));assert.throws(()=>markup('x^'));});
test('October workbench and trig lab use structural rendering',()=>{const lesson=read('04.10.26.html');assert.match(lesson,/const ruleTabs=\$\$\(/);assert.match(lesson,/AnnaMath\.render\(\$\('#workEquation'\)/);assert.match(lesson,/<mroot>/);assert.match(lesson,/<mfrac>/);assert.match(read('22.11.26-lab.html'),/AnnaMath\.render\(\$\("radval"\)/);});

test('legacy inline parsers reject unsupported tokens and preserve unary precedence',()=>{
 for(const file of ['11.10.26.html','11.10.26-lab.html']){
 const src=read(file).match(/const MATH_NS='http:\/\/www\.w3\.org\/1998\/Math\/MathML';[\s\S]*?function fillMath\(el,expr\)\{[^\n]*\}/)?.[0];
 assert.ok(src,file);
 const document={createElementNS(namespaceURI,tagName){return {namespaceURI,tagName,children:[],append(...parts){this.children.push(...parts)},setAttribute(){},replaceChildren(...nodes){this.children=nodes}}},createTextNode(textContent){return {tagName:'#text',textContent}}};
 const build=new vm.Script(src+';mathNode').runInNewContext({document,Math,Number});
 const negative=build('-x^2').children[0];assert.equal(negative.children[0].tagName,'mo');assert.equal(negative.children[1].tagName,'msup');assert.throws(()=>build('x@2'));assert.equal(build('2^-3').children[0].tagName,'msup');
 }
});

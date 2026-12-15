// Fixed equivalents verified against the repository's TeX preambles.
// Never execute commands or load definitions from a student's document.
const macros={};
function define(names,value){
  for(const name of names.split(' '))macros['\\'+name]=value;
}
const tex=String.raw;
for(const [names,unit] of Object.entries({
  'm met metr metre':'м','ms mps':'м/с','secnd second':'с',kg:'кг',kmh:'км/ч',
  'km kms':'км',hour:'ч',nterm:'Н',Hz:'Гц',rads:'рад/с',lpm:'л/мин',
  'rub RUB':'руб.','thrub thousand':'тыс. руб.',mln:'млн руб.'
}))define(names,tex`\,\text{${unit}}`);
define('vv vect',tex`\overrightarrow{#1}`);
define('vct',tex`\vec{#1}`);
for(const v of 'abpq')define(v+'v',tex`\vec{${v}}`);
define('dotprod',tex`\mathbin{\cdot}`);
define('unit siunit',tex`\,\text{#1}`);
define('punit',tex`\,\text{кг}\cdot\text{м/с}`);
define('acc aunit mss',tex`\,\text{м/с}^{2}`);
define('ang',tex`\angle #1`);
define('degc',tex`^{\circ}`);
define('modu',tex`\pmod{#1}`);
define('mix mixed',tex`#1\,\frac{#2}{#3}`);
define('tg tang tangent',tex`\operatorname{tg}`);
define('ctg cotang',tex`\operatorname{ctg}`);
define('nuval',tex`v_{#1}(#2)`);
define('xbar',tex`\overline{x}`);
define('pct',tex`\,\%`);
define('sys',tex`\left(#1\right)_{#2}`);
define('gcdop nodr nodop nodmath',tex`\operatorname{НОД}`);
define('lcmop nokop nokmath',tex`\operatorname{НОК}`);
define('E',tex`\mathsf{E}`);
define('Prb',tex`\mathsf{P}`);
define('modv',tex`\left|#1\right|`);
define('const',tex`\mathrm{const}`);
define('plane',tex`(#1)`);
export function notation(formula){
  // These names have more than one meaning in different teaching materials.
  return formula.replace(/\\pct\{([\d.,]+)\}/g,'$1\\pct')
    .replace(/\\vect\{([A-Z])\}\{([A-Z])\}/g,'\\vect{$1$2}')
    .replace(/(\d)\\dd\b/g,'$1^{\\circ}')
    .replace(/\\Q\b(?!\s*\()/g,'\\mathbb{Q}');
}
export function normalizeUnits(source){
  // A nested $^2$ inside a unit otherwise splits the enclosing formula.
  return source.replace(/\\(unit|siunit)\{([^{}$]+)\\textsuperscript\{(\d+)\}\}/g,'\\$1{$2}^{$3}')
    .replace(/\\(unit|siunit)\{([^{}$]+)\$\^(\d+)\$\}/g,'\\$1{$2}^{$3}');
}
export function mathOptions(displayMode){
  return {output:'mathml',displayMode,trust:false,throwOnError:true,strict:'ignore',
    maxExpand:500,maxSize:12,macros:{...macros}};
}

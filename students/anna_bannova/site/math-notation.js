/* Strict parser for teacher-authored notation; no eval or external dependencies. */
(function(root){"use strict";
function mathMarkup(input){
 const supers={"⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6","⁷":"7","⁸":"8","⁹":"9","⁻":"-","⁺":"+","ᵐ":"m","ⁿ":"n","⁄":"/","ˣ":"x"};
 let src=String(input).replace(/<sup>(\d+|k)<\/sup>√\(([^<>]+)\)/g,(_,n,a)=>`root(${a};${n})`).replace(/<sup>(\d+|k)<\/sup>√(\d+|[a-z])/g,(_,n,a)=>`root(${a};${n})`).replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]+)√(\d+|[a-z])/g,(_,n,a)=>`root(${a};${[...n].map(c=>supers[c]).join("")})`).replace(/<sup>([^<>]+)<\/sup>/g,"^($1)").replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ᵐⁿ⁄ˣ]+/g,m=>"^("+[...m].map(c=>supers[c]).join("")+")").replace(/√(\d+|[a-z])/g,"sqrt($1)").replace(/−/g,"-").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/\[/g,"(").replace(/\]/g,")").trim();
 const rx=/\s+|(?:arcctg|arccos|arcsin|arctg|sqrt|root|sin|cos|ctg|tg)(?![a-zA-Z])|\d+(?:[.,]\d+)?|[a-zA-Zα-ωΑ-Ω]|[()+\-*/·×÷^=;,<>≠≤≥→⇒±:]/gy;
 const ts=[];let pos=0;while(pos<src.length){rx.lastIndex=pos;const m=rx.exec(src);if(!m)throw Error("Unsupported token: "+src.slice(pos)+" in "+input);if(!/^\s+$/.test(m[0]))ts.push(m[0]);pos=rx.lastIndex;}
 let k=0;const peek=()=>ts[k],take=()=>ts[k++],expect=x=>{if(take()!==x)throw Error("Expected "+x+" in "+input)},esc=x=>String(x).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"),E=(t,...x)=>`<${t}>${x.join("")}</${t}>`,O=x=>E("mo",esc(x==="-"?"−":x)),R=(...x)=>E("mrow",...x),F=(x,y)=>E("mfrac",ungroup(x),ungroup(y)),ungroup=x=>x.startsWith("<mrow><mo>(</mo>")&&x.endsWith("<mo>)</mo></mrow>")?x.slice(18,-16):x;
 // Strip only the exact outer grouping tags; their lengths are derived rather than hard coded.
 function bare(x){const a="<mrow><mo>(</mo>",b="<mo>)</mo></mrow>";return x.startsWith(a)&&x.endsWith(b)?x.slice(a.length,-b.length):x;}
 function atom(){const t=take();if(t==="("){const a=rel();expect(")");return R(O("("),a,O(")"))}if(t==="sqrt"||t==="root"){expect("(");const a=sum();if(t==="sqrt"){expect(")");return E("msqrt",a)}expect(";");const b=sum();expect(")");return E("mroot",a,b)}if(t&&/^\d/.test(t))return E("mn",esc(t));if(t&&/^[a-zA-Zα-ωΑ-Ω]+$/.test(t)){const f=/^(?:arcctg|arccos|arcsin|arctg|sin|cos|ctg|tg)$/.test(t),a=f?`<mi mathvariant="normal">${t}</mi>`:E("mi",esc(t));if((f||t==="f")&&peek()==="("){take();const b=rel();expect(")");return R(a,O("("),b,O(")"))}return a}throw Error("Unexpected "+t+" in "+input)}
 function power(){let a=atom();if(peek()==="^"){take();a=E("msup",a,bare(unary()))}return a}
 function unary(){if(peek()==="-"||peek()==="+")return R(O(take()),unary());return power()}
 function starts(t){return !!t&&(/^[a-zA-Zα-ωΑ-Ω0-9]/.test(t)||t==="(")}
 function mul(){let a=unary();while(["*","/","·","×","÷",":"].includes(peek())||starts(peek())){const t=peek();if(starts(t)){a=R(a,unary());continue}take();const b=unary();a=t==="/"?E("mfrac",bare(a),bare(b)):R(a,O(t==="*"?"·":t),b)}return a}
 function sum(){let a=mul();while(["+","-","±"].includes(peek()))a=R(a,O(take()),mul());return a}
 function rel(){let a=sum();while(["=","≠","<",">","≤","≥","→","⇒",";",","].includes(peek()))a=R(a,O(take()),sum());return a}
 const content=rel();if(k!==ts.length)throw Error("Unparsed "+input);return '<math xmlns="http://www.w3.org/1998/Math/MathML">'+content+'</math>';
}
function render(target,source){const html=mathMarkup(source);target.innerHTML=html;return target.firstElementChild}

// Formula fragments with Russian measurement units. Preserve the units and
// punctuation as text, render only complete mathematical fragments.
function renderEquation(target,source){
 const doc=target.ownerDocument,frag=doc.createDocumentFragment();
 for(const part of String(source).split(/(км\/ч|км|мин|ч|с|м)(?![а-яё])/gi)){
  if(!part)continue;
  if(/^(?:км\/ч|км|мин|ч|с|м)$/i.test(part)){frag.append(doc.createTextNode(part));continue}
  const leading=part.match(/^\s*(?:[=⇒;]\s*)?/)[0],trailing=part.match(/\s*$/)[0],body=part.slice(leading.length,part.length-trailing.length);
  if(leading)frag.append(doc.createTextNode(leading));
  if(body){const span=doc.createElement('span');try{render(span,body);frag.append(span)}catch(error){frag.append(doc.createTextNode(body));}}
  if(trailing)frag.append(doc.createTextNode(trailing));
 }
 target.replaceChildren(frag);
}
root.AnnaMath=Object.freeze({markup:mathMarkup,render,renderEquation});
})(globalThis);

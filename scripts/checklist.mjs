// Local, opt-in helpers. Never run TeX, publish files or modify originals.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual as equal} from 'node:util';
import {describe,decode,marker,parseMarker} from '../services/homework/materials.mjs';

function check(ok,reason){if(!ok)throw Error(reason)}

// Only compress a single paragraph with explicit speaker labels. If the
// inverse is ambiguous, keep the original including its line endings.
export function compact(raw){
  if(!/^\[[ПУ]\] /.test(raw)||/[\r\n]/.test(raw.trimEnd()))return raw;
  const text=raw.replace(/(^| )\[([ПУ])\](?=[ \n])/g,(_,space,who)=>(space?'\n':'')+who);
  const restored=text.replace(/(^|\n)([ПУ])(?=[ \n])/g,(_,breaks,who)=>(breaks?' ':'')+'['+who+']');
  return restored===raw?text:raw;
}

// A simple path-A list only. Other layouts keep their regular HAOS workflow.
export function attach(tex,id,subject,count,policy){
  check(/^[a-z0-9_]+\/\d{4}-\d\d-\d\d$/.test(id)&&['math','physics','chemistry'].includes(subject),'identity');
  const [student,date]=id.split('/');
  check(Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date,'date');
  check(Number.isSafeInteger(count)&&count>0&&['required','optional','unknown'].includes(policy),'settings');
  check(!/HAOS-(BEGIN|END)/.test(tex)&&tex.split('\\begin{document}').length===2&&
    tex.split('\\end{document}').length===2&&tex.trimEnd().endsWith('\\end{document}'),'document');
  const body=tex.split('\\begin{document}')[1];
  const sections=body.split(/^[ \t]*\\section\*?\{(?:\\textcolor\{accent\}\{Тренировочный блок\}|Тренировочный блок)\}[ \t]*\r?\n/m);
  check(sections.length===2,'heading');
  const lines=sections[1].split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  check(/^\\begin\{enumerate\}(?:\[itemsep=\d+pt\])?$/.test(lines.shift()),'list');
  const tasks=[];
  while(lines[0]?.startsWith('\\item ')){
    const statement=lines.shift().slice(6).trim();
    check(statement&&!/^\[|(?<!\\)%|\\(?:item|begin|end|includegraphics|input|include|task|label|ref)\b/.test(statement),'complex-item');
    tasks.push({stream:'exercise',number:tasks.length+1,part:0,statement,obligation:policy==='unknown'?null:policy});
  }
  check(tasks.length===count&&lines.shift()==='\\end{enumerate}','count');
  if(/^\\(?:clearpage|newpage)$/.test(lines[0]))lines.shift();
  check(/^\\section\*?\{(?:\\textcolor\{accent\}\{Ответы\}|Ответы)\}$/.test(lines[0]),'answers');
  const input={teacherKey:null,timezone:null,hasFigures:false,
    plan:{version:1,studentKey:null,checklistId:null,subject,mode:'A',
      days:[{exercises:count,formulas:0,parts:[]}]},blocks:[{tasks}]};
  const meta={format:'haos-material-1',type:'checklist',assignmentId:id,input};
  const out=tex+(tex.endsWith('\n')?'':'\n')+marker(meta);
  const stem=date.slice(8)+'.'+date.slice(5,7)+'.'+date.slice(2,4);
  const file=describe('students/'+student+'/tex_docs/'+stem+'.tex');
  check(equal(parseMarker(out),meta)&&equal(decode(file,Buffer.from(out)).value,input),'roundtrip');
  return out;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const [mode,src,dst,id,subject,n,policy,...extra]=process.argv.slice(2);
    check(src&&dst&&!extra.length&&((mode==='compact'&&!id)||(mode==='attach'&&policy)),'arguments');
    const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(readFileSync(src));
    const out=mode==='compact'?compact(raw):attach(raw,id,subject,Number(n),policy);
    writeFileSync(dst,out,{flag:'wx',mode:0o600});
    console.log(out===raw?'original':mode==='compact'?'compact':'verified');
  }catch(e){console.error(e.code==='EEXIST'?'destination-exists':/^[a-z-]+$/.test(e.message)?e.message:'check-input');process.exitCode=1}
}

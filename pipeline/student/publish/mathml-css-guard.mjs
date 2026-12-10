// MathML layout guard: CSS display must preserve native mathematical layout.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {mathmlBrowserPlan} from './mathml-browser-plan.mjs';

const MATH_TAGS='math|mrow|mi|mn|mo|mtext|mspace|mfrac|msqrt|mroot|msup|msub|msubsup|mover|munder|munderover|mpadded|mphantom|mmultiscripts|semantics';
const tag=new RegExp('(?:^|[\\s>+~|,(])(?:'+MATH_TAGS+')(?=$|[\\s.#:\\[>+~,)])','i');
const mathStart=/<math\b|http:\/\/www\.w3\.org\/1998\/Math\/MathML/i;
const safe=new Set(['math','inline math','block math','math inline','math block','none','revert','revert-layer']);
const normalize=value=>value.trim().toLowerCase().replace(/\s+/g,' ');
function stripComments(css){return css.replace(/\/\*[\s\S]*?\*\//g,m=>m.replace(/[^\n]/g,' '));}
function lastDisplay(body){
  const values=[...body.matchAll(/(?:^|;)\s*display\s*:\s*([^;{}]+)(?=;|$)/gi)]
    .map(x=>({value:normalize(x[1].replace(/\s*!important\s*$/i,'')),important:/!\s*important\s*$/i.test(x[1])}));
  return (values.filter(x=>x.important).at(-1)||values.at(-1))?.value;
}
function target(selector,classes=new Set()){
  // Ignore attribute contents and :not() arguments. The rightmost compound
  // must be a MathML tag, a functional selector containing one, or math's *.
  const s=selector.replace(/\[[^\]]*\]/g,'').replace(/:not\([^()]*\)/gi,'');
  const chunks=s.trim().split(/\s+(?![^()]*\))|[>+~](?![^()]*\))/).filter(Boolean);
  const last=chunks.at(-1)||'';
  const classMatch=/^\./.test(last)&&[...last.matchAll(/\.([_a-zA-Z][\w-]*)/g)].some(m=>classes.has(m[1]));
  return classMatch||tag.test(last)||(/^\*(?:[.#:]|$)/.test(last)&&tag.test(s)&&!/[+~]/.test(s));
}
function issue(file,line,selector,value){return {file,line,selector:selector.trim(),value,code:'MATHML_DISPLAY'};}
function lineAt(source,offset){return source.slice(0,offset).split('\n').length;}
export function scanCss(source,file='<css>',offset=0,classes=new Set()){
  const css=stripComments(source),findings=[];
  // Leaf rules, including those inside @media/@supports. Mask quoted braces
  // so generated content cannot interfere with finding rule boundaries.
  const masked=css.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g,m=>m.replace(/[{}]/g,' '));
  for(const match of masked.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
    const selector=css.slice(match.index,match.index+match[1].length).replace(/^\s*(?:@(?:import|charset|namespace)\b[^;]*;\s*)+/gi,'').trim();
    if(selector.startsWith('@')||!selector.split(/,(?![^()]*\))/).some(s=>target(s,classes)))continue;
    const value=lastDisplay(match[2]);
    if(value&&!safe.has(value))findings.push(issue(file,offset+lineAt(source,match.index+match[1].search(/\S/)),selector,value));
  }
  return findings;
}
function mathClasses(source){
  const classes=new Set();
  const tags=new RegExp('<(?:'+MATH_TAGS+')\\b[^>]*>','gi');
  for(const m of source.matchAll(tags)){
    const value=attr(m[0],'class');
    if(value)for(const cls of value.split(/\s+/))if(cls)classes.add(cls);
  }
  return classes;
}
export function scanHtml(source,file='<html>'){
  const findings=[];
  // Ignore script contents; literal CSS in dynamically injected styles is
  // exercised by the browser guard rather than interpreted as static HTML.
  const html=source.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,m=>m.replace(/[^\n]/g,' '));
  const classes=mathClasses(html);
  for(const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)){
    findings.push(...scanCss(m[1],file,lineAt(html,m.index+m[0].indexOf('>')+1)-1,classes));
  }
  const re=new RegExp('<('+MATH_TAGS+')\\b[^>]*>','gi');
  for(const m of html.matchAll(re)){
    const style=m[0].match(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const value=style&&lastDisplay(style[1]??style[2]??style[3]);
    if(value&&!safe.has(value))findings.push(issue(file,lineAt(html,m.index),m[1]+'[style]',value));
  }
  return findings;
}
function read(root,file){return fs.readFileSync(path.resolve(root,file),'utf8');}
function relative(root,file){return path.relative(root,file).replaceAll('\\','/');}
function localRef(root,from,reference){
  const clean=reference.split(/[?#]/,1)[0].trim();
  if(!clean||/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(clean))return null;
  let decoded;try{decoded=decodeURIComponent(clean);}catch{return null;}
  const target=decoded.startsWith('/')?path.resolve(root,'.'+decoded):path.resolve(path.dirname(from),decoded);
  if(!target.startsWith(path.resolve(root)+path.sep)||!fs.existsSync(target)||!fs.statSync(target).isFile())return null;
  return target;
}
function attr(tag,name){return tag.match(new RegExp('\\s'+name+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))','i'))?.slice(1).find(x=>x!==undefined);}
function imports(css){
  return [...stripComments(css).matchAll(/@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^\s;)]+))\s*\)?/gi)].map(m=>m[1]??m[2]??m[3]);
}
export function scanLesson(root,htmlFile){
  const file=path.resolve(root,htmlFile),source=read(root,file);
  const findings=scanHtml(source,relative(root,file)),seen=new Set(),classes=mathClasses(source);
  function visit(from,ref){
    const target=localRef(root,from,ref);
    if(!target||seen.has(target))return;
    seen.add(target);
    const css=read(root,target);
    findings.push(...scanCss(css,relative(root,target),0,classes));
    for(const nested of imports(css))visit(target,nested);
  }
  if(mathStart.test(source)){
    for(const m of source.matchAll(/<link\b[^>]*>/gi)){
      const href=attr(m[0],'href'),rel=attr(m[0],'rel');
      if(href&&rel?.toLowerCase().split(/\s+/).includes('stylesheet'))visit(file,href);
    }
    for(const m of source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi))
      for(const ref of imports(m[1]))visit(file,ref);
  }
  return findings;
}
export function assertLessonMathmlCss(root,htmlFile){
  const findings=scanLesson(root,htmlFile);
  if(findings.length)throw new Error('MathML CSS guard: preserve native display; move block/flex/grid layout to the HTML wrapper.\n'+findings.map(x=>x.file+':'+x.line+' '+x.selector+' { display: '+x.value+' }').join('\n'));
}
export function walk(root,dir){
  const full=path.join(root,dir);
  if(!fs.existsSync(full))return [];
  return fs.readdirSync(full,{withFileTypes:true}).flatMap(x=>{
    const f=path.join(dir,x.name);
    if(x.isDirectory())return ['node_modules','.git'].includes(x.name)?[]:walk(root,f);
    return x.isFile()?[f.replaceAll('\\','/')]:[];
  });
}
export function audit(root=process.cwd(),student=''){
  const dirs=['students','shared','design-system','pipeline/relevant_docs'];
  if(student){
    if(!/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(student))throw new Error('Invalid MathML cabinet');
    dirs.splice(0,dirs.length,'students/'+student);
    if(!fs.existsSync(path.join(root,dirs[0],'site','index.html')))throw new Error('MathML cabinet is absent');
  }
  const files=dirs.flatMap(dir=>walk(root,dir)).filter(x=>/\.(html|css)$/i.test(x)).sort();
  const findings=[],pages=[];
  for(const f of files){
    const source=read(root,f);
    findings.push(...(/\.css$/i.test(f)?scanCss(source,f):student?scanLesson(root,f):scanHtml(source,f)));
    if(f.startsWith('students/')&&/\.html$/i.test(f)&&mathStart.test(source))pages.push(f);
  }
  return {files:files.length,students:[...new Set(files.filter(f=>f.startsWith('students/')).map(f=>f.split('/')[1]))].length,mathPages:pages,findings};
}
export function changedPaths(root,base,{head='HEAD',includeRenameSources=false}={}){
  const sha=/^[0-9a-f]{40}$/i;
  if(!sha.test(base??'')||(head!=='HEAD'&&!sha.test(head)))return null;
  try{
    const options=includeRenameSources?['--no-renames']:[];
    return new Set(execFileSync('git',['diff','--name-only','-z',...options,base,head,'--'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean));
  }catch{return null;}
}
function main(){
  const root=process.cwd(),student=process.env.MATHML_STUDENT||'',result=audit(root,student);
  const blocking=result.findings;
  const summary={files:result.files,students:result.students,student,mathPages:result.mathPages.length,findings:result.findings,blocking};
  const report={...result,student,blocking};
  if(process.argv.includes('--browser-plan')){
    const plan=mathmlBrowserPlan({
      root,changed:changedPaths(root,process.env.MATHML_BASE_SHA),mathPages:result.mathPages,forceFull:Boolean(student),
      shardCount:Number(process.env.MATHML_SHARDS||6)
    });
    const browserPlan={
      mode:'shadow',full:plan.full,shardFileCounts:plan.shards.map(files=>files.length),proposedShards:plan.proposedShards
    };
    report.browserPlan=browserPlan;
    summary.browserPlan=browserPlan;
  }
  fs.mkdirSync('mathml-audit',{recursive:true});
  fs.writeFileSync('mathml-audit/static.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(summary,null,2));
  if(process.argv.includes('--gate')&&blocking.length)process.exitCode=1;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main();

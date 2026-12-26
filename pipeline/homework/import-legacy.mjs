// Private preflight. TeX is inert input, and no store or publishing API is imported.
import {legacyBlocks} from './legacy-blocks.mjs';
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const hash=b=>createHash('sha256').update(b).digest('hex');
function body(s){
  const t=s.replace(/(?<!\\)%.*/g,'');
  return t.match(/\\begin\{document\}([\s\S]*?)\\end\{document\}/)?.[1]??'';
}
function dateIn(s){
  const m=s.match(/(?<!\d)(\d\d)\.(\d\d)\.(\d{4}|\d\d)(?!\d)|(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d)/);
  if(!m)return null;
  const iso=m[4]?m[0]:['20'+m[3].slice(-2),m[2],m[1]].join('-');
  return Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().slice(0,10)===iso?iso:null;
}

// Only flat numbered lists in the training section. Abstain on resets or nested lists.
export function exercises(t){
  const start=/тренировочный\s+блок|тренировочные\s+(?:упражнения|задачи|задания)/iu.exec(t);
  if(!start)return [];
  const block=t.slice(start.index)
    // An intervening self-check can have its own list before exercises resume.
    .replace(/^\s*\\subsection\*?\{Самопроверка[^\n]*[\s\S]*?(?=^\s*\\section\*?\{Тренировочный блок)/gimu,'')
    .split(/^\s*(?:\\(?:section|topic|subsection|sect|chapter|title|maintitle)|\{\\Large)[^\n]{0,50}(?:ответы|самопроверка|решения к)/imu)[0];
  if(/\\(?:alph|Alph|roman)\*|\\setcounter\{enumi\}/.test(block))return [];
  const tasks=block.split(/\\(?:task|vectask|exercise|ex|textbf)\{(\d+)\.?\}/);
  if(tasks.length>1){
    if(block.includes('\\begin{enumerate}'))return [];
    const items=[];
    for(let i=1;i<tasks.length;i+=2){
      const text=tasks[i+1].split(/\\(?:subsection|section|clearpage|newpage)\b/)[0].trim();
      if(Number(tasks[i])!==items.length+1||!text)return [];
      items.push(text);
    }
    return items;
  }
  const rows=[];
  let at=null;
  for(const m of block.matchAll(/\\(begin|end)\{enumerate\}(?:\[([^\]]*)\])?|\\item\b|\\begin\{(?:itemize|description)\}/g)){
    if(m[1]==='begin'){
      const opts=m[2]??'';
      const n=opts.match(/(?:^|,)\s*start\s*=\s*(\d+)/)?.[1];
      if(at!==null || (n?Number(n)!==rows.length+1:rows.length&&!/\bresume\b/.test(opts)))return [];
      at=-1;
    }else if(at!==null){
      if(at>=0){
        const row=block.slice(at,m.index).trim();
        if(!row||row.startsWith('['))return [];
        rows.push(row);
      }
      if(m[1]==='end')at=null;
      else if(m[0]==='\\item')at=m.index+m[0].length;
      else return [];
    }
  }
  return at===null?rows:[];
}

// Shared numeric windows are retrieval hints only. Adjacent windows can overlap.
function windows(t){
  const words=t.toLowerCase().replaceAll('ё','е').replace(/\\[a-z]+/g,' ')
    .match(/[а-я]+|\d+|[a-z]|[-+=^<>]/g)??[];
  const out=new Set();
  for(let i=8;i<words.length;i++){
    const a=words.slice(i-8,i+1);
    const numbers=a.filter(w=>/^\d/.test(w)).length;
    if(numbers && (numbers>=3||a.filter(w=>w.length>=3&&!/^\d/.test(w)).length>=4)
      && new Set(a).size>=5)out.add(a.join(' '));
  }
  return out;
}

function citation(t){
  const m=t.match(/чек[-‑ ]листа?\s+«([^»]+)»\s+от\s+(\d{1,2})\s+([а-я]+)\s+(20\d\d)/iu);
  if(!m)return null;
  const month='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ').indexOf(m[3].toLowerCase())+1;
  return {title:m[1].toLowerCase(),date:[m[4],String(month).padStart(2,'0'),m[2].padStart(2,'0')].join('-')};
}

// Same-day reviews can predate the next lesson. Require two different
// complete expressions, ignoring only typesetting commands and whitespace.
function compactMath(t){
  return t.replace(/\\(?:bigl|bigr|left|right|displaystyle|big|quad)(?![a-zA-Z])|\s+|\$/g,'');
}

export function preview(files){
  const statements=new Map();
  const seen=new Map(),index=new Map(),texts=new Map();
  const records=files.map(({path,bytes})=>{
    const sha256=hash(bytes),row={path,sha256,date:dateIn(path.split('/').at(-1)),status:'unsupported'};
    if(seen.has(sha256))return {...row,status:'duplicate',original:seen.get(sha256)};
    seen.set(sha256,path);
    if(!/\.tex$/i.test(path))return row;
    const t=body(bytes.toString('utf8'));
    if(!t||t.includes('\uFFFD'))return row;
    texts.set(row,t);
    if(path.startsWith('review_docs/')||/ревью домашней/iu.test(t.slice(0,1800))){
      if(/официальный ключ.{0,30}отсутству/iu.test(t))return {...row,status:'missing-key'};
      const mentions=[...t.matchAll(/\\hyperref\[task:(\d+)\]\{(?:\\textbf\{)?\1\}?\}\s*&/g)].map(m=>Number(m[1]));
      const count=t.match(/представлено решений\s*&\s*(\d+)\s+из\s+(\d+)/iu);
      Object.assign(row,{status:'review',mentions:[...new Set(mentions)],candidates:[],
        reported:count?{presented:Number(count[1]),total:Number(count[2])}:null});
    }else if(/чек[-‑ ]лист/iu.test(t.slice(0,1800))||/сборник упражнений/iu.test(t.slice(0,1800))){
      const supplement=!/чек[-‑ ]лист/iu.test(t.slice(0,1800));
      const flat=supplement?exercises('Тренировочный блок\n'+t.slice(t.indexOf('\\exercise{1}'))):exercises(t);
      if(supplement)row.supplement=true;
      const dated=/\\sub(?:section|topic|sect)\*?\{\d\d\.\d\d/.test(t);
      const extra=!supplement&&(dated||!flat.length)?legacyBlocks(t):[];
      const blocks=flat.length&&flat.length!==extra.length?
        flat.map((text,i)=>({text,number:i+1})):extra;
      const items=blocks.map(b=>b.text);
      statements.set(row,items.map(s=>compactMath(s).replace(/\.$/,'')));
      row.status=items.length?'checklist':'manual';
      row.items=blocks.map(({text,...labels},i)=>({...labels,ordinal:i+1,sha256:hash(text)}));
      items.forEach((s,i)=>{
        for(const key of windows(s)){
          // Suppress windows reused across different tasks, even in a single document.
          index.set(key,index.has(key)?null:{row,ordinal:i+1});
        }
      });
    }
    return row;
  });
  for(const r of records.filter(r=>r.status==='review')){
    const t=texts.get(r),ref=citation(t),hits=new Map(),compact=compactMath(t);
    for(const w of windows(t)){
      const hit=index.get(w);
      if(!hit)continue;
      if(!hits.has(hit.row))hits.set(hit.row,new Map());
      const a=hits.get(hit.row);
      a.set(hit.ordinal,(a.get(hit.ordinal)??0)+1);
    }
    for(const q of records.filter(q=>q.status==='checklist')){
      if(!q.date||!r.date)continue;
      const days=(Date.parse(r.date)-Date.parse(q.date))/86400000;
      const cited=Boolean(ref&&ref.date===q.date&&texts.get(q).toLowerCase().includes(ref.title));
      const matches=Object.fromEntries(hits.get(q)??[]);
      const count=Object.values(matches).reduce((a,b)=>a+b,0);
      const exact=days===0?statements.get(q).flatMap((s,i,all)=>
        s.length>=14&&/\d/.test(s)&&all.indexOf(s)===i&&compact.includes(s)?[i+1]:[]):[];
      if(!cited&&exact.length<2&&(days<1||days>14||count<4))continue;
      const conflict=Boolean((ref&&!cited)||days<0||r.mentions.some(i=>i<1||i>q.items.length)||
        (r.reported&&(r.reported.total!==q.items.length||r.reported.presented>r.reported.total)));
      r.candidates.push({source:q.path,sha256:q.sha256,cited,conflict,matches,count,...(exact.length>=2&&{exact})});
    }
    r.state=r.candidates.length>1?'ambiguous':!r.candidates.length?'unlinked':
      r.candidates[0].conflict?'conflict':'verify';
  }
  return {version:1,dryRun:true,records};
}

// Never follow directory links into another pupil's files.
export function scan(root){
  const files=[];
  function walk(dir){
    for(const name of readdirSync(join(root,dir)).sort()){
      const path=dir+'/'+name,file=join(root,path),stat=lstatSync(file);
      if(stat.isSymbolicLink())throw Error('symlink');
      if(stat.isDirectory())walk(path);
      else if(stat.isFile()&&/\.(tex|pdf)$/i.test(name))files.push({path,bytes:readFileSync(file)});
    }
  }
  for(const name of readdirSync(root).sort()){
    if(!['tex_docs','tex_doсs','review_docs','pdf_docs','chemistry','formulas'].includes(name))continue;
    if(!lstatSync(join(root,name)).isDirectory())throw Error('invalid directory');
    walk(name);
  }
  if(!files.length)throw Error('empty archive');
  return preview(files);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv.length!==3||process.env.CI)throw Error();
    console.log(JSON.stringify(scan(process.argv[2])));
  }catch{console.error('Expected one readable local cabinet outside CI.');process.exitCode=1;}
}

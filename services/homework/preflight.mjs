// Validate the exact bytes destined for GitHub against one committed tree.
// This command never stages or writes data. The importer runs in memory.
import {execFileSync} from 'node:child_process';
import {readFileSync,lstatSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {describe,decode,parseMarker,check} from './materials.mjs';
import {ingest} from './ingest.mjs';
import {sourceDate} from './operations.mjs';

export function preflight(student,path,bytes,store,{input,unlinked=false}={}){
  const file=describe(path);
  check(file?.kind==='review'&&file.ext==='tex'&&file.student===student&&
    /^[a-z0-9_]+$/.test(student)&&!path.includes('\\')&&sourceDate(file.stem),'review-path');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const marker=parseMarker(text);
  check(/\\begin\{document\}/.test(text)&&text.split('\\end{document}').length===2,'document');
  if(marker){
    check(['haos-material-2','haos-material-3'].includes(marker.format)&&!unlinked,'review-marker');
    if(input!==undefined)check(isDeepStrictEqual(marker.input,input),'json-drift');
  }else{
    check(unlinked&&input===undefined,'missing-marker');
    check(decode(file,bytes).historical!==undefined,'invalid-review');
  }
  const result=ingest([path],()=>bytes,{list:store.list,read:store.read,create:()=>{}});
  const issue=result.queue[0];
  if(!marker){
    check(issue?.reason==='review-needs-source','invalid-unlinked');
    return {status:'unlinked',registered:false,candidates:issue.candidates};
  }
  check(!issue,issue?.reason);
  const targets=[...result.created,...result.unchanged];
  check(targets.length===1,'target');
  return {status:result.created.length?'ready':'unchanged',target:targets[0],attempt:marker.attempt??marker.input.attempt};
}

function run(){
  const [student,path,option,...extra]=process.argv.slice(2);
  check(path&&extra.length===0&&describe(path)?.student===student&&/^[a-z0-9_]+$/.test(student),'arguments');
  const git=(...args)=>execFileSync('git',args,{maxBuffer:26000000});
  const head=git('rev-parse','HEAD').toString().trim();
  const tree=new Map(git('ls-tree','-rz',head,'--','students/'+student+'/').toString()
    .split('\0').filter(Boolean).map(line=>[line.slice(line.indexOf('\t')+1),line.split('\t')[0]]));
  function committed(p){
    if(!tree.has(p))return;
    check(/^100(644|755) blob /.test(tree.get(p)),'tracked-type');
    return git('show',head+':'+p);
  }
  const local=p=>{
    check(lstatSync(p).isFile()&&lstatSync(p).size<=25000000,'local-file');
    return readFileSync(p);
  };
  const bytes=local(path),previous=committed(path);
  check(!previous||previous.equals(bytes),'tex-conflict');
  const result=preflight(student,path,bytes,{
    list:()=>[...tree.keys()].filter(p=>p.startsWith('students/'+student+'/homework/')&&p.endsWith('/checklist-input.json')),
    read:p=>{const b=committed(p);return b&&JSON.parse(b);}
  },option==='--unlinked'?{unlinked:true}:option?{input:JSON.parse(local(option))}:{});
  console.log(JSON.stringify({head,...result}));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{run();}catch(e){
    console.error('HAOS preflight: '+(/^[a-z-]+$/.test(e.message)?e.message:'invalid-input'));
    process.exitCode=1;
  }
}

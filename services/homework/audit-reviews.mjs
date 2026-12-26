// Local, read-only replay of tracked reviews. Never stage, publish or grade an
// archive. Only references, reason codes and candidate coordinates are printed.
import {execFileSync} from 'node:child_process';
import {ingest} from './ingest.mjs';
import {describe} from './materials.mjs';

const git=(...args)=>execFileSync('git',args,{maxBuffer:26000000});
const student=process.argv[2];
if(student&&!/^[a-z0-9_]+$/.test(student))throw Error('Use a single student directory name');
const tree=git('ls-tree','-rz','HEAD','--','students/'+(student?student+'/':'')).toString().split('\0');
const files=new Set(tree.filter(line=>/^100(?:644|755) blob /.test(line)).map(line=>line.slice(line.indexOf('\t')+1)));
const reviews=[...files].filter(path=>describe(path)?.kind==='review');
const load=path=>git('show','HEAD:'+path);
const result=ingest(reviews,load,{
  list:id=>[...files].filter(p=>p.startsWith('students/'+id+'/homework/')&&p.endsWith('/checklist-input.json')),
  read:p=>files.has(p)?JSON.parse(load(p)):undefined,
  create:()=>{throw Error('ready-for-import');}
});
console.log(JSON.stringify({alreadyImported:result.unchanged.length,
  candidates:result.queue.filter(q=>q.candidates?.length).length,queue:result.queue},null,2));

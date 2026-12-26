// Build the student tree solely from immutable Git blobs. Never traverse the
// operator's local student directories, even for an already registered lesson.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {operations,sourceDate} from './operations.mjs';
import {describe} from './materials.mjs';
import {operationsStart} from './ui/analytics.mjs';

export function committedSnapshot(cwd=process.cwd()){
  const git=(...args)=>execFileSync('git',args,{cwd,maxBuffer:64000000});
  const revision=git('rev-parse','HEAD').toString().trim();
  const tree=git('ls-tree','-rz',revision,'students','services/homework').toString().split('\0').filter(Boolean).map(line=>{
    const i=line.indexOf('\t'),[mode,type,sha]=line.slice(0,i).split(' ');
    return {mode,type,sha,path:line.slice(i+1)};
  });
  const dir=mkdtempSync(join(tmpdir(),'haos-public-'));
  try{
    const selected=tree.filter(({path})=>{
      const f=describe(path);
      return /^students\/[\w-]+\/(?:homework\/.+\.json|student-contract\.json|site\/data\/(?:competency-catalog\.json|lessons\/[^/]+\.lesson\.json))$/.test(path)||
        (f&&sourceDate(f.stem)>=operationsStart);
    });
    for(const entry of selected){
      if(!/^100(644|755)$/.test(entry.mode)||entry.path.split('/').some(s=>s==='..'||s==='.'||s.includes('\\')))
        throw Error('Unsupported tracked path');
    }
    // Batch reads keep large archives fast while avoiding external checkout filters.
    for(let i=0;i<selected.length;i+=40){
      const batch=selected.slice(i,i+40);
      const raw=execFileSync('git',['cat-file','--batch'],{cwd,input:batch.map(e=>e.sha+'\n').join(''),maxBuffer:256000000});
      let pos=0;
      for(const entry of batch){
        const end=raw.indexOf(10,pos);
        const [sha,type,size]=raw.toString('ascii',pos,end).split(' ');
        pos=end+1;
        if(sha!==entry.sha||type!=='blob'||!/^\d+$/.test(size)||pos+Number(size)>=raw.length)
          throw Error('Incomplete Git object');
        const target=join(dir,entry.path);
        mkdirSync(dirname(target),{recursive:true});
        writeFileSync(target,raw.subarray(pos,pos+Number(size)),{flag:'wx',mode:0o600});
        pos+=Number(size)+1;
      }
    }
    return {tree,data:operations(join(dir,'students')),revision:git('rev-parse',revision+'^{tree}').toString().trim(),
      checked:Date.parse(git('log','-1','--format=%cI',revision).toString().trim())};
  }finally{rmSync(dir,{recursive:true,force:true});}
}

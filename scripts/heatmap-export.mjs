#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {load,json,sha,requireThat} from '../pipeline/audit/inventory.mjs';
function git(...args){return execFileSync('git',args,{encoding:'utf8',maxBuffer:64*1024*1024});}
try{
  const args=process.argv.slice(2);
  let reportFile=null,out=null;
  while(args.length){
    const flag=args.shift(),value=args.shift();if(!value)throw Error('Missing value for '+flag);
    if(flag==='--report')reportFile=path.resolve(value);
    else if(flag==='--out')out=path.resolve(value);
    else throw Error('Unknown option '+flag);
  }
  requireThat(reportFile&&out,'--report FILE and --out FILE required');
  const root=git('rev-parse','--show-toplevel').trim();
  requireThat(path.resolve(root)===process.cwd(),'Run from repository root');
  const report=load(reportFile);
  requireThat(Array.isArray(report.files),'Invalid apply report');
  const files=git('diff','HEAD','--name-only','-z').split('\0').filter(Boolean).sort();
  requireThat(JSON.stringify(files)===JSON.stringify([...report.files].sort()),'Working tree diff differs from reviewed write-set');
  requireThat(!git('diff','HEAD','--diff-filter=ADRTUXB','--name-only').trim(),'Only modifications of tracked files supported');
  const writes=files.map(file=>{
    const tracked=git('ls-tree','HEAD','--',file).trim();
    const m=/^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/.exec(tracked);
    requireThat(m&&m[3]===file,'Not a normal tracked file: '+file);
    requireThat(!fs.lstatSync(file).isSymbolicLink(),'Symlink not supported');
    const content=fs.readFileSync(file,'utf8');
    return {path:file,mode:m[1],type:'blob',baseBlobSha:m[2],sha256:sha(content),content};
  });
  const result={version:1,batchId:report.batchId,baseCommitSha:git('rev-parse','HEAD').trim(),baseTreeSha:git('rev-parse','HEAD^{tree}').trim(),writes};
  fs.writeFileSync(out,json(result));
  console.log(json({baseCommitSha:result.baseCommitSha,baseTreeSha:result.baseTreeSha,files:writes.length,out}));
}catch(e){console.error('heatmap-export: '+e.message);process.exitCode=1;}

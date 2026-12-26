#!/usr/bin/env node
import path from 'node:path';
import {applyBatch} from '../pipeline/audit/apply.mjs';
import {load,json} from '../pipeline/audit/inventory.mjs';
function run(args){
  let root=process.cwd(),manifest=null,mode=null;
  while(args.length){
    const flag=args.shift();
    if(flag==='--help'){console.log('node scripts/heatmap-apply.mjs --manifest FILE (--dry-run|--apply) [--root DIR]');return;}
    if(flag==='--dry-run'||flag==='--apply'){if(mode)throw Error('Choose exactly one mode');mode=flag;continue;}
    const value=args.shift();if(!value)throw Error('Missing value for '+flag);
    if(flag==='--manifest')manifest=path.resolve(value);
    else if(flag==='--root')root=path.resolve(value);
    else throw Error('Unknown option '+flag);
  }
  if(!manifest||!mode)throw Error('--manifest and explicit --dry-run or --apply required');
  console.log(json(applyBatch(root,load(manifest),{dryRun:mode==='--dry-run'})));
}
try{run(process.argv.slice(2));}catch(e){console.error('heatmap-apply: '+e.message);process.exitCode=1;}

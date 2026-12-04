#!/usr/bin/env node
import path from 'node:path';
import {applyBatch} from '../pipeline/audit/apply.mjs';
import {load,json} from '../pipeline/audit/inventory.mjs';
const args=process.argv.slice(2);
try{
  if(args[0]==='--help'){console.log('node scripts/heatmap-validate.mjs --manifest FILE [--root DIR]');}
  else{
    let root=process.cwd(),file=null;
    while(args.length){
      const flag=args.shift(),value=args.shift();if(!value)throw Error('Missing value for '+flag);
      if(flag==='--manifest')file=path.resolve(value);
      else if(flag==='--root')root=path.resolve(value);
      else throw Error('Unknown option '+flag);
    }
    if(!file)throw Error('--manifest required');
    console.log(json(applyBatch(root,load(file),{dryRun:true})));
  }
}catch(e){console.error('heatmap-validate: '+e.message);process.exitCode=1;}

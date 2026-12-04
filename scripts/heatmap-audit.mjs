#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {inventory,json} from '../pipeline/audit/inventory.mjs';
function run(args){
  const o={root:process.cwd(),students:[],limit:50,offset:0,includeReviewed:false,includeSources:false};
  let output=null;
  while(args.length){
    const flag=args.shift();
    if(flag==='--help'){console.log('node scripts/heatmap-audit.mjs [--students id,id] [--limit 50] [--offset 0] [--sources] [--include-reviewed] [--new-only] [--out DIR] [--root DIR]');return;}
    if(flag==='--sources'){o.includeSources=true;continue;}
    if(flag==='--new-only'){o.newOnly=true;continue;}
    if(flag==='--include-reviewed'){o.includeReviewed=true;continue;}
    const v=args.shift();if(!v)throw Error('Missing value for '+flag);
    if(flag==='--students')o.students=v.split(',').filter(Boolean);
    else if(flag==='--limit')o.limit=Number(v);
    else if(flag==='--offset')o.offset=Number(v);
    else if(flag==='--out')output=path.resolve(v);
    else if(flag==='--root')o.root=path.resolve(v);
    else throw Error('Unknown option '+flag);
  }
  const {root,...options}=o,{pack,...report}=inventory(root,options);
  if(output){
    fs.mkdirSync(output,{recursive:true});
    fs.writeFileSync(path.join(output,'inventory.json'),json(report));
    fs.writeFileSync(path.join(output,'review-pack.json'),json(pack));
    const draft={version:1,batchId:'replace-with-unique-id',reviewer:'REVIEW REQUIRED',lessons:pack.lessons.map(l=>({studentId:l.studentId,date:l.date,fingerprints:l.fingerprints,reviewStatus:'partial',additions:[],unresolved:['Full semantic review required']}))};
    fs.writeFileSync(path.join(output,'manifest.draft.json'),json(draft));
  }
  console.log(json({total:report.total,counts:report.counts,queueSize:report.queueSize,selected:pack.lessons.length,blocked:report.blocked,outsideV2:report.outsideV2,output}));
}
try{run(process.argv.slice(2));}catch(e){console.error('heatmap-audit: '+e.message);process.exitCode=1;}

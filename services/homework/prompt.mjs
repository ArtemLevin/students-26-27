// The model fills a worksheet. Identity, scope and evidence still come from the register.
import { randomUUID,createHash } from 'node:crypto';
import { canonicalCode } from '../../shared/homework/taxonomy.mjs';

export function worksheet(days){
  const first=days[0];
  return {format:'haos-review-1',batchId:randomUUID(),teacherKey:first.teacherKey,
    studentKey:first.studentKey,checklistId:first.manifest.checklistId,
    rows:days.flatMap(({manifest:m})=>m.leaves.map(l=>({
      assignmentId:m.assignmentId,revision:m.revision,itemId:l.itemId,status:'UNKNOWN'
    }))),unmatchedEvidenceRefs:[]};
}

function fields(data,names){
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!names.includes(k)))
    throw Error('Unexpected worksheet field');
}

// Stable per-batch identifiers keep a retried preview/import byte-identical.
function diagnosis(d,row,batchId){
  fields(d,['code','note','severity','confidence']);
  const digest=createHash('sha256').update(JSON.stringify([batchId,row.itemId,d.code,row.locator])).digest('hex');
  const id=[digest.slice(0,8),digest.slice(8,12),'8'+digest.slice(13,16),'a'+digest.slice(17,20),digest.slice(20,32)].join('-');
  return {id,evidenceRef:row.evidenceRef,stepLocator:row.locator,competencyIds:[],
    rootCause:true,taxonomyCode:canonicalCode(d.code),note:d.note,severity:d.severity,
    confidence:d.confidence,dedupeKey:digest};
}

export function toDraft(sheet,pack){
  fields(sheet,['format','batchId','teacherKey','studentKey','checklistId','rows','unmatchedEvidenceRefs']);
  const {teacherKey,studentKey,batchId,checklistId,rows,unmatchedEvidenceRefs}=sheet;
  if(sheet.format!=='haos-review-1'||!Array.isArray(rows)||!pack.length)throw Error('Missing context');
  const pending=new Map(rows.map(r=>[r.itemId,r])),proposals=[];
  if(pending.size!==rows.length)throw Error('Repeated observation');
  const groups=pack.map(({manifest:m,assignment:a})=>{
    if(a.createdBy!==teacherKey||a.studentKey!==studentKey||m.checklistId!==checklistId)
      throw Error('Wrong context');
    const observations=[];
    for(const leaf of m.leaves){
      const row=pending.get(leaf.itemId);
      if(!row||row.assignmentId!==a.id||row.revision!==a.revision)throw Error('Missing or stale row');
      pending.delete(row.itemId);
      const keys=['assignmentId','revision','itemId','status'];
      if(row.status==='UNKNOWN'){fields(row,keys);continue;}
      fields(row,[...keys,'attemptId','evidenceRef','locator','answerVerdict','solutionVerdict','error']);
      const {itemId,status,attemptId,evidenceRef,locator,answerVerdict,solutionVerdict}=row;
      observations.push({itemId,status,locator,evidenceRef,...(attemptId!==undefined&&{attemptId})});
      if(['NOT_PRESENTED','UNREADABLE'].includes(status)){
        if(row.error!==undefined||answerVerdict!==undefined||solutionVerdict!==undefined)
          throw Error('Cannot grade unavailable evidence');
      }else{
        if(!answerVerdict||!solutionVerdict)throw Error('Separate verdicts required');
        if(row.error!==undefined&&status==='CORRECT')throw Error('Unexpected diagnosis');
        proposals.push({itemId,answerVerdict,solutionVerdict,
          ...(row.error!==undefined&&{errors:[diagnosis(row.error,row,batchId)]})});
      }
    }
    return {assignmentId:a.id,revision:a.revision,observations};
  });
  if(pending.size)throw Error('Extra observation');
  return {teacherKey,draft:{version:1,batchId,studentKey,groups,unmatchedEvidenceRefs},proposals};
}

// Bind an unregistered checklist locally. Never silently replace a different identity.
export function bindChecklist(input,{teacherKey,studentKey,timezone,checklistId=randomUUID()}){
  const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  if(![teacherKey,studentKey,checklistId].every(v=>typeof v==='string'&&uuid.test(v))||
      !timezone||!input.plan||!Array.isArray(input.blocks))throw Error('Missing register values');
  new Intl.DateTimeFormat('ru',{timeZone:timezone});
  const result=structuredClone(input);
  for(const [target,key,value] of [[result,'teacherKey',teacherKey],[result,'timezone',timezone],
    [result.plan,'studentKey',studentKey],[result.plan,'checklistId',checklistId]]){
    if(target[key]!=null&&target[key]!==value)throw Error('Conflicting register value');
    target[key]=value;
  }
  return result;
}

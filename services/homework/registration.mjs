import { createHash } from 'node:crypto';
import { checkPack } from '../../pipeline/homework/intake.mjs';
import { verifyPdf } from '../../pipeline/homework/pdf.mjs';
import { validateRecord,time } from '../../pipeline/homework/validate.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function requirePack(condition, field) {
  if (!condition) throw Error('HAOS registration: '+field);
}

// Stable UUIDv8 identifiers use the private checklist key and structural coordinates.
// A different document must receive a fresh checklist key from the producer.
function key(...coordinates) {
  const h=sha256(JSON.stringify(coordinates));
  return [h.slice(0,8),h.slice(8,12),'8'+h.slice(13,16),'a'+h.slice(17,20),h.slice(20,32)].join('-');
}

function fields(data, allowed) {
  requirePack(data && typeof data==='object' && !Array.isArray(data) &&
    Object.keys(data).every(k=>allowed.includes(k)), 'unexpected field');
}

// The generator provides the initial plan once and the final printable leaves once.
// Build the canonical manifest and the teacher's register from the same rows.
export function checklistStructure(input,revision) {
  fields(input,['plan','teacherKey','timezone','lessonRef','hasFigures','blocks']);
  const {plan,teacherKey,timezone,lessonRef,hasFigures,blocks}=input;
  validateRecord('checklist-plan',plan);
  requirePack(typeof hasFigures==='boolean' && Array.isArray(blocks) &&
    blocks.length===plan.days.length, 'blocks or figures');
  const {studentKey,subject,checklistId,mode}=plan;
  const snapshots=blocks.map(block=>{
    fields(block,['practiceDate','dueAt','tasks']);
    const {practiceDate,dueAt,tasks}=block;
    requirePack(Array.isArray(tasks),'tasks');
    const id=key(checklistId,'assignment',practiceDate ?? 'single');
    const leaves=tasks.map(task=>{
      fields(task,['stream','number','part','statement','obligation','competencyIds','reason']);
      const {stream,number,part,statement}=task;
      return {itemId:key(id,stream,number,part),stream,number,part,statement};
    });
    const items=tasks.map(({statement,obligation,competencyIds=[],reason},i)=>({
      id:leaves[i].itemId,ordinal:i+1,title:statement,obligation,competencyIds,
      rubricVersion:'math-v1',...(reason!==undefined && {reason})
    }));
    const assignment={id,studentKey,subject,timezone,createdBy:teacherKey,state:'draft',
      revision,sourceRef:checklistId,items,...(dueAt!==undefined && {dueAt}),
      ...(lessonRef!==undefined && {lessonRef})};
    const manifest={version:1,assignmentId:id,checklistId,revision,mode,leaves,
      ...(practiceDate!==undefined && {practiceDate})};
    return {assignment,manifest};
  });
  const totals=checkPack(plan,snapshots);
  snapshots.sort((a,b)=>plan.days.findIndex(d=>d.practiceDate===a.manifest.practiceDate)-
    plan.days.findIndex(d=>d.practiceDate===b.manifest.practiceDate));
  return {plan,snapshots,totals,hasFigures};
}

// The read-only folder view checks the structure only. Registration still requires the PDF.
export function prepareChecklist(input,pdf,revision) {
  const {plan,snapshots,totals,hasFigures}=checklistStructure(input,revision);
  requirePack(Buffer.isBuffer(pdf) && pdf.subarray(-1024).includes('%%EOF'),'PDF trailer');
  const verification=verifyPdf(plan,snapshots,pdf,{hasFigures});
  return {plan,snapshots,totals,verification,hasFigures};
}

export function preview(row) {
  const {totals,verification,snapshots}=JSON.parse(row.document);
  return {checklistId:row.checklist_id,revision:row.revision,fingerprint:row.fingerprint,
    issued:Boolean(row.confirmation),totals,verification,
    days:snapshots.map(({assignment:a,manifest:m})=>({
      practiceDate:m.practiceDate ?? null,dueAt:a.dueAt ?? null,
      units:a.items.length,required:a.items.filter(item=>item.obligation==='required').length,
      optional:a.items.filter(item=>item.obligation==='optional').length
    }))};
}

export function issueCommands(row, confirmation, pdf) {
  fields(confirmation,['checklistId','fingerprint','teacherKey','issuedAt','visualReason']);
  const {teacherKey,issuedAt,fingerprint,checklistId,visualReason}=confirmation;
  const {plan,snapshots,verification}=JSON.parse(row.document);
  requirePack(fingerprint===row.fingerprint && checklistId===plan.checklistId,'stale checklist');
  requirePack(sha256(pdf)===verification.sha256 && sha256(row.pdf)===verification.sha256,'PDF changed');
  requirePack(time(issuedAt)<=Date.now(),'future issue');
  if (visualReason!==undefined)
    requirePack(typeof visualReason==='string' && visualReason.trim() && visualReason.length<=512,'reason');
  if (verification.status!=='text_verified') {
    requirePack(verification.reason!=='extraction' && visualReason,'visual review required');
  }
  checkPack(plan,snapshots);
  return snapshots.map(({assignment:a})=>{
    requirePack(a.createdBy===teacherKey,'teacher');
    const payload={...a,state:'active',issuedAt};
    validateRecord('assignment',payload);
    return {kind:'create',eventId:key(a.id,'issue'),assignmentId:a.id,actor:teacherKey,
      expectedVersion:0,at:issuedAt,payload};
  });
}

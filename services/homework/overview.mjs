import { dashboardItems } from '../../shared/homework/metrics.mjs';
import { createHash } from 'node:crypto';

export function day(instant,zone) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(new Date(instant));
}

// No raw UUID, statement, attachment, free-form comment or solution in the browser payload.
export function overview({records,pending=[]},asOf,names={},zone='Europe/Moscow') {
  const queue=new Set();
  const byId=new Map(records.map(s=>[s.assignment.id,s]));
  for (const candidate of pending) {
    const s=byId.get(candidate.assignment_id);
    if (s && s.reviews.filter(r=>r.attemptId===candidate.attempt_id).length===candidate.initial_revision)
      queue.add(candidate.item_id);
  }
  const people=new Map();
  const assignments=records.map((source,index)=>{
    const a=source.assignment;
    const snapshot={...source,asOf};
    const first=dashboardItems(snapshot), latest=dashboardItems(snapshot,'latest-approved');
    if (!people.has(a.studentKey)) people.set(a.studentKey,people.size+1);
    const fallback='Ученик '+createHash('sha256').update(a.studentKey).digest('hex').slice(0,6).toUpperCase();
    const label=names[a.studentKey];
    return {person:people.get(a.studentKey),name:typeof label==='string' && label.trim()?label:fallback,
      subject:a.subject,date:day(a.issuedAt,zone),deadline:a.dueAt?day(a.dueAt,zone):null,
      number:index+1,items:first.map((row,i)=>({...row,
        pending:queue.has(a.items.find(item=>item.ordinal===row.number).id),
        lastScore:latest[i].score,lastReviewed:latest[i].reviewed}))};
  });
  return {assignments,asOf,today:day(asOf,zone),zone,demo:false};
}

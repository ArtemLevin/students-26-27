// A worksheet is not a submission. Count observation coverage independently of
// quality and preserve the original denominator when a learner retries an item.
export function project(works,last=false,now=Date.now()){
  return works.map(w=>{
    const items=w.items.map((item,k)=>{
      const {status,answer,solution,cause,...task}=item;
      const initial={status,answer,solution,cause};
      const attempts=[initial,...(w.history??[]).map(rows=>rows[k])];
      // UNKNOWN may mean that this task was outside a partial resubmission.
      const current=attempts.findLast(x=>x.status!=='UNKNOWN')??initial;
      const observed=last?current:initial;
      return {...task,...observed,attempts,
        improved:!!initial.solution && initial.solution!=='correct' && current.solution==='correct',
        // Follow-up is based on current evidence even in the first-attempt view.
        overdue:!w.issue && item.required===true && Date.parse(item.dueAt)<now &&
          current.status==='NOT_PRESENTED'};
    });
    return {...w,items,date:w.name.slice(0,10),display:w.display||w.student};
  });
}
export function summary(works){
  const all=works.flatMap(w=>w.items);
  const count=fn=>all.filter(fn).length;
  const known=count(x=>x.status!=='UNKNOWN'),absent=count(x=>x.status==='NOT_PRESENTED');
  return {works:works.length,reviewed:works.filter(w=>w.review).length,
    complete:works.filter(w=>w.items.length && w.items.every(x=>x.status!=='UNKNOWN')).length,
    n:all.length,known,presented:known-absent,absent,unreadable:count(x=>x.status==='UNREADABLE'),
    assessed:count(x=>x.solution),correct:count(x=>x.solution==='correct'),
    partial:count(x=>x.solution==='partial'),incorrect:count(x=>x.solution==='incorrect'),
    answer:count(x=>x.answer==='correct'),answers:count(x=>['correct','incorrect','missing'].includes(x.answer)),
    improved:count(x=>x.improved),deadlines:count(x=>x.required && Number.isFinite(Date.parse(x.dueAt))),
    overdue:count(x=>x.overdue),issues:works.filter(w=>w.issue).length};
}
export function grouped(works,key){
  const groups=new Map();
  for(const w of works){
    const value=key(w);
    if(!groups.has(value))groups.set(value,[]);
    groups.get(value).push(w);
  }
  return [...groups].map(([id,rows])=>({id,rows,...summary(rows)}));
}

// A repeated signal must occur in distinct checklists of the same student
// and subject. Multiple items of one worksheet do not constitute repetition.
export function repeated(works){
  const groups=new Map();
  for(const w of works)for(const item of w.items){
    if(!item.solution || item.solution==='correct')continue;
    const type=item.cause||item.status;
    const key=JSON.stringify([w.student,w.subject,type]);
    if(!groups.has(key))groups.set(key,{type,student:w.student,display:w.display,
      subject:w.subject,lessons:new Set(),count:0});
    const group=groups.get(key);
    group.lessons.add(w.name);
    group.count++;
  }
  return [...groups.values()].filter(g=>g.lessons.size>=2)
    .sort((a,b)=>b.lessons.size-a.lessons.size||b.count-a.count);
}

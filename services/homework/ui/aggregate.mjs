export const labels={math:'Математика',physics:'Физика',chemistry:'Химия'};
export const subjectName=key=>Object.hasOwn(labels,key)?labels[key]:key;
export const shift=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);

export function selectRows(data,{from,to,subject,person,last}) {
  return data.assignments.filter(a=>a.date>=from && a.date<=to &&
    (!subject || a.subject===subject) && (!person || String(a.person)===person))
    .flatMap(a=>a.items.map(item=>({...item,a,
      score:last?item.lastScore:item.score,reviewed:last?item.lastReviewed:item.reviewed})));
}

export function totals(rows) {
  const count=fn=>rows.filter(fn).length;
  const n=rows.length, done=count(x=>x.complete), tried=done+count(x=>x.partial);
  const assessed=rows.filter(x=>x.score!==null);
  const points=assessed.reduce((s,x)=>s+x.score,0);
  const due=count(x=>x.due), timely=count(x=>x.timely), reviewed=count(x=>x.reviewed);
  return {n,done,tried,reviewed,due,timely,points,scored:assessed.length,
    completion:n?done/n:null,quality:assessed.length?points/(100*assessed.length):null,
    punctuality:due?timely/due:null,coverage:tried?reviewed/tried:null,
    debt:count(x=>x.overdue&&!x.unknown),unknown:count(x=>x.unknown),
    uncertain:count(x=>x.uncertain),pending:count(x=>x.pending),
    unclear:count(x=>x.overdue&&x.unknown)};
}

// Use contiguous buckets over the chosen issue dates. Preserve empty groups as gaps.
export function series(rows,from,to) {
  const days=(Date.parse(to)-Date.parse(from))/86400000+1;
  if (!Number.isFinite(days)||days<1) return [];
  const step=Math.ceil(days/8);
  const buckets=Array.from({length:Math.ceil(days/step)},(_,i)=>({
    start:shift(from,i*step),end:shift(from,Math.min(days-1,(i+1)*step-1)),rows:[]
  }));
  for (const r of rows) {
    const k=Math.floor((Date.parse(r.a.date)-Date.parse(from))/86400000/step);
    if (buckets[k]) buckets[k].rows.push(r);
  }
  return buckets.map(b=>({...b,...totals(b.rows)}));
}

// This key is only a shortlist. Revalidate the entire public sheet before writing.
export function signature(rows){
  return JSON.stringify(rows.map(r=>JSON.stringify([r.practiceDate??null,r.stream,r.number,r.part,
    r.statement.trim().replace(/\s+/gu,' ')])).sort());
}

export function identify(rows,subject,entries){
  const key=signature(rows);
  const hits=entries.filter(e=>e.key===key&&e.subject===subject);
  if(!hits.length)throw Error('missing-checklist');
  if(hits.length!==1)throw Error('ambiguous-checklist');
  return hits[0];
}

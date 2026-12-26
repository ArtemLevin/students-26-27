// Both readers use the same coordinates and grading matrix. Bound private
// worksheets require an explicit local validator, never bundled in the client.
function check(value){if(!value)throw Error('Invalid homework input');}

const solutions={
  CORRECT:['correct'],CORRECT_WITH_MINOR_NOTATION:['correct'],
  INCORRECT:['incorrect'],PARTIALLY_CORRECT:['partial'],
  INCOMPLETE:['partial','incorrect'],MISSING_REQUIRED_ELEMENT:['partial','incorrect'],
  CORRECT_ANSWER_WRONG_REASONING:['partial','incorrect']
};

function verdict(row,canonicalCode){
  const {status,answerVerdict:answer,solutionVerdict:solution}=row;
  check(typeof status==='string');
  if(['UNKNOWN','NOT_PRESENTED','UNREADABLE'].includes(status)){
    check(answer==null && solution==null && row.error==null);
    return {status};
  }
  check(Object.hasOwn(solutions,status) && solutions[status].includes(solution));
  check(['correct','incorrect','missing','unknown','not_applicable'].includes(answer));
  if(status==='CORRECT_ANSWER_WRONG_REASONING') check(answer==='correct');
  if(solution==='correct') check(['correct','not_applicable','unknown'].includes(answer));
  // Local review files may include a cause. Never send free-form notes to the UI.
  let cause;
  if(canonicalCode && row.error?.code && status!=='CORRECT'){
    try{cause=canonicalCode(row.error.code);}catch{/* Unrecognised diagnoses stay private. */}
  }
  return {status,answer,solution,...(cause&&cause!=='UNKNOWN'&&{cause})};
}

const coordinate=r=>JSON.stringify([r.practiceDate??null,r.stream,r.number,r.part]);
const normalize=s=>s.trim().replace(/\s+/gu,' ');

export function match(input,pack,items,sheet,{canonicalCode,toDraft}={}){
  check(Array.isArray(sheet.rows) && sheet.rows.length);
  const bound=sheet.format==='haos-review-1';
  if(bound){
    // No revision history in a raw checklist. Accept only the initial worksheet.
    check(input.plan.studentKey && input.plan.checklistId && input.teacherKey);
    check(toDraft);
    toDraft(sheet,pack);
  }else{
    check(sheet.format==='haos-unbound-1' && Object.keys(sheet).every(k=>['format','rows'].includes(k)));
  }
  const lookup=new Map(items.map((item,i)=>[bound?item.itemId:coordinate(item),i]));
  const results=new Map();
  for(const row of sheet.rows){
    const i=lookup.get(bound?row.itemId:coordinate(row));
    check(i!==undefined && !results.has(i));
    if(!bound) check(typeof row.statement==='string' && normalize(row.statement)===normalize(items[i].statement));
    results.set(i,verdict(row,canonicalCode));
  }
  // Apply only after the whole file passes. An omitted item remains unknown.
  for(const [i,result] of results) Object.assign(items[i],result);
}

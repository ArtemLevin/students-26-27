// Fixed synthetic identifiers make cross-record mutations reproducible.
export const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');

export function golden() {
  const link = {studentKey:id(1), assignmentId:id(2)};
  const items = Array.from({length:13}, (_,i)=>({
    id:id(10+i),ordinal:i+1,title:'Задание '+(i+1),competencyIds:[],rubricVersion:'math-v1',
    obligation:i<10?'required':i<12?'optional':'excused', ...i===12 && {reason:'Освобождение'}
  }));
  const assignment = {studentKey:id(1),id:id(2),revision:1,sourceRef:id(3),createdBy:id(4),
    subject:'math',state:'active',timezone:'Europe/Moscow',issuedAt:'2026-01-01T10:00:00Z',
    dueAt:'2026-01-04T12:00:00+03:00',items};
  const submissions = items.slice(0,9).map((item,i)=>({
    ...link,id:id(30+i),source:'demo',idempotencyKey:String(i),attachmentRefs:[id(60+i),id(70+i)],
    submittedAt:'2026-01-04T09:00:00Z',receivedAt:'2026-01-04T09:01:00Z',
    attempts:[{id:id(40+i),itemId:item.id,attemptNo:1,aidLevel:'unknown',
      workState:i<7?'completed':i===7?'attempted_partial':'not_attempted_confirmed'}]
  }));
  const reviews = [100,75,50,75,100,'unknown'].map((score,i)=>({
    ...link,id:id(50+i),attemptId:id(40+i),reviewer:id(4),revision:1,rubricVersion:'math-v1',
    status:'approved',approvedAt:'2026-01-05T08:30:00Z',evidenceRefs:[id(60+i)],
    answerVerdict:'correct',solutionVerdict:i===5?'incorrect':'correct',
    errors:i===5?[{id:id(90),taxonomyCode:'ALG-SIGN',competencyIds:[],evidenceRef:id(65),
      stepLocator:'2',rootCause:true,severity:'major',note:'Потерян минус',confidence:1,dedupeKey:'e1'}]:[],
    criterionScores:Object.fromEntries(['method','reasoning','calculation','answer','presentation']
      .map(k=>[k,{score,reason:'Синтетический пример'}]))
  }));
  return {assignment,submissions,reviews,asOf:'2026-01-06T00:00:00Z'};
}

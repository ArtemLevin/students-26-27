import { golden,id } from '../../contracts/homework-analytics-v1/fixtures/golden.mjs';
import { overview } from './overview.mjs';

// Fictional names and deterministic fixtures. No database or private files are read.
export function sample() {
  const people=['Алиса Белова','Борис Ланин','Вера Орлова','Глеб Миронов','Дина Ясная',
    'Илья Озеров','Лиза Соколова','Матвей Луговой','Полина Кедрова','Роман Полевой'];
  const names={},records=[],pending=[];
  const asOf='2026-12-12T09:00:00Z';
  let seed=423;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  for (let week=0;week<8;week++) for (const [i,name] of people.entries()) {
    const fixture=golden();
    const n=week*people.length+i;
    const key=x=>id(10000+1000*n+x);
    const studentKey=id(1000+i);
    names[studentKey]=name;
    const date=days=>new Date(Date.parse(asOf)-(54-week*7-days-i%3)*86400000).toISOString();
    const a=fixture.assignment;
    Object.assign(a,{id:key(1),studentKey,subject:['math','physics','math','chemistry','math'][i%5],
      issuedAt:date(0),dueAt:date(2)});
    a.items=a.items.slice(0,6+i%5);
    const submissions=[],reviews=[];
    for (const [j,item] of a.items.entries()) {
      item.id=key(10+j);
      const chance=[.64,.76,.69,.84,.74,.87,.82,.92][week]+(i%4-1.5)*.045;
      const complete=rand()<chance;
      if (!complete && rand()<.35) continue;
      const workState=complete?'completed':rand()<.65?'attempted_partial':'not_attempted_confirmed';
      const link={studentKey,assignmentId:a.id};
      const sent=date(rand()<.86?1:2.5);
      const s={...link,id:key(30+j),source:'demo',idempotencyKey:String(j),attachmentRefs:[key(50+j)],
        submittedAt:sent,receivedAt:sent,attempts:[{id:key(70+j),itemId:item.id,attemptNo:1,workState,aidLevel:'unknown'}]};
      submissions.push(s);
      if (workState==='not_attempted_confirmed') continue;
      if (week===7 && rand()<.22) {
        pending.push({assignment_id:a.id,item_id:item.id,attempt_id:key(70+j),initial_revision:0});
        continue;
      }
      const score=complete?Math.min(100,Math.max(25,25*Math.round(
        ([75,68,82,73,86,79,91,84][week]+(rand()-.5)*60+(i%3-1)*6)/25))):25;
      const r=structuredClone(fixture.reviews[0]);
      Object.assign(r,link,{id:key(90+j),attemptId:key(70+j),approvedAt:date(2.75),
        evidenceRefs:s.attachmentRefs,solutionVerdict:score===100?'correct':'partial'});
      for (const c of Object.values(r.criterionScores)) c.score=score;
      reviews.push(r);
      if (week<7 && score<75 && rand()<.55) {
        submissions.push({...s,id:key(120+j),idempotencyKey:'retry'+j,submittedAt:date(4),receivedAt:date(4),
          attempts:[{...s.attempts[0],id:key(140+j),attemptNo:2,workState:'completed'}]});
        reviews.push({...r,id:key(160+j),attemptId:key(140+j),approvedAt:date(5),
          solutionVerdict:'correct',criterionScores:fixture.reviews[0].criterionScores});
      }
    }
    records.push({assignment:a,submissions,reviews,asOf});
  }
  return {...overview({records,pending},asOf,names),demo:true};
}

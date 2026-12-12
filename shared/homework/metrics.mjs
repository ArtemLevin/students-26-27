import { time, validateRecord, validateSnapshot } from '../../pipeline/homework/validate.mjs';

const weights = {method:30, reasoning:25, calculation:25, answer:10, presentation:10};

export function scoreMathV1(criteria) {
  if (!criteria) return null;
  let points = 0, total = 0;
  for (const [key, weight] of Object.entries(weights)) {
    const {score} = criteria[key];
    if (score === 'unknown') return null;
    if (score === 'na') continue;
    points += weight * score;
    total += weight;
  }
  return total ? points / total : null;
}

function ratio(numerator, denominator, unknown = 0, excluded = 0) {
  return {numerator, denominator, unknown, excluded,
    value:denominator ? numerator / denominator : null};
}

// Completion and timeliness use all documented submissions, independent of review selection.
function analyze(snapshot, view) {
  const history = validateSnapshot(snapshot);
  const {assignment:a, asOf} = snapshot;
  const due = a.dueAt && time(a.dueAt);
  const matured = due !== undefined && due <= time(asOf);
  const rows = [];
  const counts = {optional:0,excused:0,cancelled:0};
  for (const item of [...a.items].sort((x,y) => x.ordinal - y.ordinal)) {
    if (item.obligation !== 'required') {
      counts[item.obligation]++;
      continue;
    }
    const list = history.get(item.id);
    const completed = list.filter(x => x.attempt.workState === 'completed');
    const partials = list.filter(x => x.attempt.workState === 'attempted_partial');
    const complete = completed.length > 0;
    const partial = !complete && partials.length > 0;
    const omitted = !complete && !partial && list.at(-1)?.attempt.workState === 'not_attempted_confirmed';
    const unknown = !complete && !partial && !omitted;
    const onTime = x => Boolean(x.submission.submittedAt && time(x.submission.submittedAt) <= due);
    const timely = completed.some(onTime);
    const review = (view === 'first' ? list[0] : list.findLast(x => x.review))?.review;
    rows.push({item,complete,partial,omitted,unknown,timely,
      timelyPartial:partials.some(onTime),
      uncertainTime:!timely && (unknown || completed.some(x => !x.submission.submittedAt)),
      review,score:scoreMathV1(review?.criterionScores)});
  }
  return {a,asOf,due,matured,counts,rows};
}

// Only numerical and categorical fields cross the local dashboard boundary.
export function dashboardItems(snapshot,view='first') {
  const {asOf,due,matured,rows}=analyze(snapshot,view);
  return rows.map(({item,complete,partial,omitted,unknown,timely,uncertainTime,review,score})=>({
    number:item.ordinal,complete,partial,omitted,unknown,score,
    reviewed:Boolean(review),due:matured,timely:matured && timely,
    uncertain:matured && uncertainTime,overdue:matured && due<time(asOf) && !complete
  }));
}

export function summarize(snapshot, view = 'first') {
  const {a,asOf,due,matured,counts,rows}=analyze(snapshot,view);
  const n = rows.length;
  const count = fn => rows.filter(fn).length;
  const complete = count(x=>x.complete), partial = count(x=>x.partial);
  const unknown = count(x=>x.unknown), omitted = count(x=>x.omitted);
  const attempted = complete + partial;
  const reviewed = count(x=>x.review);
  const scored = rows.filter(x=>x.score !== null);
  const earned = scored.reduce((sum,x)=>sum+x.score,0);
  const excluded = a.items.length - n;
  function verdict(key) {
    const total = count(x=>['correct','incorrect','partial'].includes(x.review?.[key]));
    const na = count(x=>x.review?.[key] === 'not_applicable');
    return ratio(count(x=>x.review?.[key] === 'correct'), total, attempted-total-na,
      excluded+n-attempted+na);
  }
  const overdue = matured && due < time(asOf);
  return validateRecord('aggregate',{
    studentKey:a.studentKey, assignmentId:a.id, subject:a.subject, asOf, metricVersion:1, view,
    assigned:n,...counts,partial,notAttempted:omitted,
    overdueUnknown:overdue ? unknown : 0, overdueConfirmed:overdue ? partial+omitted : 0,
    timelyPartial:a.dueAt ? count(x=>x.timelyPartial) : 0,
    missingAnswers:count(x=>x.review?.answerVerdict === 'missing'),
    completion:ratio(complete,n,unknown,excluded),
    completionUpper:ratio(complete+unknown,n,unknown,excluded),
    attempted:ratio(attempted,n,unknown,excluded),
    punctuality:matured ? ratio(count(x=>x.timely),n,count(x=>x.uncertainTime),excluded)
      : ratio(0,0,0,n+excluded),
    accuracy:verdict('answerVerdict'),solution:verdict('solutionVerdict'),
    reviewCoverage:ratio(reviewed,attempted,attempted-reviewed,n-attempted+excluded),
    scoreCoverage:ratio(scored.length,reviewed,reviewed-scored.length,n-reviewed+excluded),
    quality:ratio(earned,scored.length*100,reviewed-scored.length,n-reviewed+excluded),
    yield:ratio(earned,(scored.length+omitted)*100,n-scored.length-omitted,excluded)
  });
}

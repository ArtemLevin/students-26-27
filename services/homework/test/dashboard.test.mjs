import test from 'node:test';
import assert from 'node:assert/strict';
import { Script } from 'node:vm';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { golden,id } from '../../../contracts/homework-analytics-v1/fixtures/golden.mjs';
import { summarize } from '../../../shared/homework/metrics.mjs';
import { sample } from '../demo.mjs';
import { overview,day } from '../overview.mjs';
import { totals,selectRows,series } from '../ui/aggregate.mjs';
import { serve,offlineDemo } from '../dashboard.mjs';
import { openStore } from '../persistence/store.mjs';

const all={from:'2025-01-01',to:'2027-01-01'};
test('dashboard verifies denominators and unknowns against canonical metrics',()=>{
  const snap=golden();
  const data=overview({records:[snap]},snap.asOf);
  const t=totals(selectRows(data,all));
  const m=summarize(snap);
  for (const k of ['completion','quality','punctuality']) assert.equal(t[k],m[k].value);
  assert.equal(t.coverage,m.reviewCoverage.value);
  assert.equal(t.unknown,m.completion.unknown);
  assert.equal(t.debt,m.overdueConfirmed);
  assert.equal(t.unclear,m.overdueUnknown);
  assert.equal(t.n,10);
  const text=JSON.stringify(data);
  for(const secret of ['Задание','reason','evidenceRef','locator','Потерян',id(1),id(2)])
    assert.ok(!text.includes(secret));
});

test('historical imports preserve the selected pupil on refresh',()=>{
  const existing=golden(), earlier=golden(), people=new Map();
  for(const record of [earlier.assignment,...earlier.submissions,...earlier.reviews]) record.studentKey=id(1000);
  const refresh=records=>overview({records},existing.asOf,{},undefined,people);
  const selected=refresh([existing]).assignments[0].person;
  const [other,same]=refresh([earlier,existing]).assignments;
  assert.equal(same.person,selected);
  assert.notEqual(other.person,selected);
});

test('weighting, missing deadlines and empty days',()=>{
  const a=golden(),b=golden();
  b.assignment.items=b.assignment.items.slice(0,1);
  b.reviews=b.reviews.slice(0,1);
  b.submissions=b.submissions.slice(0,1);
  delete b.assignment.dueAt;
  const rows=selectRows(overview({records:[a,b]},a.asOf),all);
  const t=totals(rows);
  assert.equal(t.quality,500/600);
  assert.equal(t.completion,8/11);
  assert.equal(t.due,10);
  assert.equal(series(rows,'2026-01-01','2026-01-03')[1].completion,null);
  assert.equal(totals([]).coverage,null);
  assert.equal(day('2026-01-01T22:30:00Z','Europe/Moscow'),'2026-01-02');
});

test('demo filters, retry view and no telemetry',()=>{
  const demo=sample();
  const rows=selectRows(demo,all), t=totals(rows);
  assert.equal(t.n,640);
  assert.equal(t.pending,17);
  assert.ok(totals(selectRows(demo,{...all,last:true})).quality>t.quality);
  assert.equal(selectRows(demo,{...all,subject:'physics',person:'1'}).length,0);
  assert.equal(selectRows(demo,{...all,person:'1'}).length,48);
  const html=offlineDemo();
  assert.ok(!html.includes('src=') && !html.includes('https://'));
  new Script(html.split('<script>')[1].split('</script>')[0]);
});

test('read-only view tracks changes without consuming the outbox or modifying history',t=>{
  const dir=mkdtempSync(join(tmpdir(),'haos-view-'));
  const writer=openStore(dir,{create:true}),reader=openStore(dir,{readOnly:true});
  t.after(()=>{reader.close();writer.close();rmSync(dir,{recursive:true,force:true,maxRetries:3});});
  assert.equal(reader.append,undefined);
  assert.equal(reader.dashboardSource().records.length,0);
  const s=golden();
  writer.append({eventId:id(100),actor:id(4),assignmentId:id(2),expectedVersion:0,
    at:s.assignment.issuedAt,kind:'create',payload:s.assignment});
  const before=writer.status();
  const view=overview(reader.dashboardSource(),s.asOf);
  assert.equal(totals(selectRows(view,all)).unclear,10);
  assert.deepEqual(writer.status(),before);
  assert.equal(writer.read(id(2)).snapshot.asOf,s.assignment.issuedAt);
});

test('local dashboard restricts method, origin, credential and static assets',async t=>{
  const {server,url}=await serve(()=>({demo:false}));
  t.after(()=>server.close());
  const link=new URL(url),base=link.origin,headers={authorization:'Bearer '+link.hash.slice(1)};
  const api=base+'/overview';
  assert.equal((await fetch(api)).status,401);
  assert.equal((await fetch(api,{headers:{...headers,origin:'https://example.org'}})).status,403);
  assert.equal((await fetch(api,{headers,method:'POST'})).status,405);
  assert.equal((await fetch(base+'/homework.sqlite',{headers})).status,404);
  const r=await fetch(api,{headers});
  assert.equal(r.headers.get('cache-control'),'no-store');
  assert.deepEqual(await r.json(),{demo:false});
  assert.equal((await fetch(base+'/dashboard.mjs')).status,200);
});

// One repository and two publication branch prefixes. No credentials, URLs or Git paths from the browser.
export const repo = 'ArtemLevin/students-26-27';
// Read Actions runs and their jobs so a repository-scoped personal token suffices.
const required = {
  'student-dashboard-tests':['Verify the affected student cabinet','merge gate'],
  'mathml-layout-regression':['MathML scope gate'],
  'lesson-publication-qa':['Lesson contract and browser fixtures']
};
const valid = value=>/^[a-f0-9]{40}$/.test(value);
export class Stop extends Error {}
function requireState(ok,message) { if (!ok) throw new Stop(message); }

export function github(token,transport=fetch) {
  return async (route,method='GET',body)=>{
    const response=await transport('https://api.github.com/repos/'+repo+'/'+route,{
      method,redirect:'error',signal:AbortSignal.timeout(90000),
      headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:body===undefined?undefined:JSON.stringify(body)
    });
    if (!response.ok) {
      if (response.status===404 && method==='GET' && /^git\/ref\/heads\/teacher-(?:pdf|review)\//.test(route)) return null;
      throw new Stop('GitHub вернул код '+response.status+'. Проверьте права, состояние ветки и правила репозитория.');
    }
    return response.json();
  };
}

export async function mainSha(api) {
  const sha=(await api('git/ref/heads/main')).object.sha;
  requireState(valid(sha),'Не удалось определить версию main.');
  return sha;
}

function identity(pr,job) {
  requireState(pr.base.ref==='main' && pr.base.repo.full_name===repo && pr.head.repo?.full_name===repo &&
    pr.head.ref===job.branch && pr.head.sha===job.head && pr.number===job.number,'Ветка PR изменилась. Автоматическое слияние остановлено.');
}

async function conflicts(api,job,paths) {
  const pulls=await api('pulls?state=open&base=main&per_page=100');
  requireState(pulls.length<100,'Слишком много открытых PR для полной проверки.');
  let own;
  for (const pr of pulls) {
    if (pr.head.ref===job.branch && pr.head.repo?.full_name===repo) {
      own=pr;
      continue;
    }
    const files=await api('pulls/'+pr.number+'/files?per_page=100');
    requireState(files.length<100 && !files.some(f=>paths.has(f.filename)||paths.has(f.previous_filename)),
      'Проверьте пересечение изменений с PR #'+pr.number+'.');
  }
  return own;
}

// Git data API writes binary blobs verbatim, then publishes one commit with exactly the reviewed paths.
export async function openPull(api,job,files,save) {
  const title=(job.kind==='review'?'Ревью ДЗ':'Занятие')+' · '+job.studentId+' · '+job.date;
  const current = async ()=>requireState(await mainSha(api)===job.baseSha,'Версия main изменилась. Повторите проверку.');
  await current();
  const own=await conflicts(api,job,new Set(files.map(f=>f.path)));
  const base=await api('git/commits/'+job.baseSha);
  const elements=[];
  for (const file of files) {
    const blob=await api('git/blobs','POST',{encoding:'base64',content:file.content.toString('base64')});
    requireState(valid(blob.sha),'Ошибка загрузки файла в GitHub.');
    elements.push({path:file.path,type:'blob',mode:'100644',sha:blob.sha});
  }
  const tree=await api('git/trees','POST',{base_tree:base.tree.sha,tree:elements});
  requireState(valid(tree.sha) && tree.sha!==base.tree.sha,'Нет новых изменений.');
  const ref='heads/'+job.branch;
  const existing=await api('git/ref/'+ref);
  if (existing) {
    // Network retries may find a branch left behind before the PR was created.
    const head=existing.object.sha;
    const commit=await api('git/commits/'+head);
    requireState(valid(head) && commit.tree.sha===tree.sha && commit.parents.length===1 &&
      commit.parents[0].sha===job.baseSha,'Существующая ветка отличается от предпросмотра.');
    job.head=head;
  } else {
    requireState(!own,'Открытый PR потерял ветку.');
    const commit=await api('git/commits','POST',{message:title,tree:tree.sha,parents:[job.baseSha]});
    requireState(valid(commit.sha),'Ошибка создания коммита.');
    job.head=commit.sha;
    await current();
    await api('git/refs','POST',{ref:'refs/'+ref,sha:job.head});
  }
  save();
  const pr=own||await api('pulls','POST',{head:job.branch,base:'main',
    title,
    body:job.kind==='review'?'Ревью домашнего задания. PDF и TeX привязаны к уроку, задания сверены с чек-листом HAOS.':'Публикация из кабинета преподавателя. Страница PDF, реестр, последнее занятие и обе карты проверены в изолированной копии.'});
  requireState(Number.isSafeInteger(pr.number),'Отсутствует номер PR.');
  job.number=pr.number;
  identity(pr,job);
  save();
}

export async function checkAndMerge(api,job) {
  const path='pulls/'+job.number;
  const pr=await api(path);
  identity(pr,job);
  if (pr.merged && valid(pr.merge_commit_sha)) return pr.merge_commit_sha;
  requireState(pr.state==='open' && !pr.draft,'PR закрыт или переведён в черновик.');
  requireState(pr.base.sha===job.baseSha && await mainSha(api)===job.baseSha,
    'База PR изменилась. Требуется повторная проверка перед слиянием.');
  const result=await api('actions/runs?event=pull_request&head_sha='+job.head+'&per_page=100');
  const runs=result.workflow_runs;
  requireState(runs.length===result.total_count && runs.every(x=>x.head_sha===job.head && x.head_branch===job.branch),
    'Список проверок неполный или относится к другой ветке.');
  const failed=runs.find(x=>x.conclusion && !['success','neutral','skipped'].includes(x.conclusion));
  requireState(!failed,'Проверки GitHub не пройдены. Откройте PR для просмотра ошибок.');
  if (runs.some(x=>x.status!=='completed')) return null;
  for (const [workflow,checks] of Object.entries(required)) {
    // Bootstrap adds the whole site, so CI runs the full matrix instead of the single-lesson job.
    const names=(job.newCabinet||job.programChanged)&&workflow==='student-dashboard-tests'
      ?['student platform v2 contract','LEVIN / ATLAS contract','merge gate']:checks;
    const run=runs.find(x=>x.path==='.github/workflows/'+workflow+'.yml');
    if (!run) return null;
    requireState(run.conclusion==='success','Обязательная проверка пропущена.');
    const {jobs,total_count}=await api('actions/runs/'+run.id+'/jobs?per_page=100');
    requireState(jobs.length===total_count && names.every(name=>jobs.some(x=>
      x.name===name && x.head_sha===job.head && x.conclusion==='success')),
      'Отсутствует успешная проверка изменённого кабинета или обязательный этап CI.');
  }
  if (pr.mergeable===null || pr.mergeable_state==='unknown') return null;
  requireState(pr.mergeable && pr.mergeable_state==='clean','Правила GitHub или конфликт требуют ручной проверки PR.');
  const fresh=await api(path);
  identity(fresh,job);
  requireState(fresh.state==='open' && !fresh.draft && fresh.mergeable_state==='clean' &&
    fresh.base.sha===job.baseSha && await mainSha(api)===job.baseSha,'Состояние PR изменилось. Проверьте PR.');
  const merged=await api(path+'/merge','PUT',{sha:job.head,merge_method:'squash'});
  requireState(merged.merged && valid(merged.sha),'GitHub не подтвердил слияние.');
  return merged.sha;
}

// A green workflow may have skipped the actual VPS job. Inspect its result separately.
export async function afterMerge(api,sha,workflow) {
  const {workflow_runs:runs}=await api('actions/workflows/'+workflow+'.yml/runs?event=push&branch=main&head_sha='+sha);
  const run=runs.find(r=>r.head_sha===sha && r.head_branch==='main' && r.event==='push');
  if (!run || run.status!=='completed') return 'waiting';
  if (run.conclusion!=='success') return 'failed';
  if (workflow==='haos-materials') return 'success';
  const {jobs}=await api('actions/runs/'+run.id+'/jobs');
  const deploy=jobs.find(j=>j.name==='deploy to VPS');
  return deploy?.conclusion==='success'?'success':deploy?.conclusion==='skipped'?'skipped':'unknown';
}

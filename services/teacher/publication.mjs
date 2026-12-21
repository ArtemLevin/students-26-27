import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {isDeepStrictEqual} from 'node:util';
import {parseMarker,describe} from '../homework/ui/source.mjs';
import {stageLesson} from './lesson-stage.mjs';
import {Stop,mainSha,openPull,checkAndMerge,afterMerge,repo} from './github.mjs';

const pilot='filipp_luzianin';
function git(root,...args) {
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_|TOKEN/i.test(k)));
  return execFileSync('git',args,{cwd:root,env:{...env,GIT_TERMINAL_PROMPT:'0'},encoding:'utf8',
    stdio:['ignore','pipe','pipe'],timeout:90000}).trim();
}

// Only refresh a remote-tracking ref. Local edits, index and current branch stay intact.
export async function syncMain(root,api) {
  const sha=await mainSha(api);
  if (git(root,'rev-parse','HEAD')===sha) return 'HEAD';
  if (!/^(?:https:\/\/github\.com\/|git@github\.com:)ArtemLevin\/students-26-27(?:\.git)?$/i.test(git(root,'remote','get-url','origin'))) {
    throw new Stop('Проверьте адрес origin в локальном клоне.');
  }
  git(root,'fetch','--no-tags','--no-write-fetch-head','origin','refs/heads/main:refs/remotes/origin/main');
  if (git(root,'rev-parse','origin/main')!==sha) throw new Stop('Изменился main. Повторите проверку.');
  return 'origin/main';
}

// The human checks the PDF and free text. Reject known private markers and validate any HAOS envelope.
export async function validatePublic(tex,date,studentId=pilot) {
  const text=new TextDecoder('utf-8',{fatal:true}).decode(tex);
  if (!text.includes('\\begin{document}') || !text.includes('\\end{document}') ||
      /github_pat_|gh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN [^\n]*PRIVATE KEY|teacherPrivateNote|privateComment|parentContact|private-review|HAOS-PRIVATE/i.test(text)) {
    throw new Stop('Проверьте полноту TeX и удалите закрытые данные перед публикацией.');
  }
  try {
    const marker=parseMarker(text);
    if (!marker) return;
    if (marker.type!=='checklist'||Object.keys(marker).some(k=>!['format','type','assignmentId','input','subject','attempt'].includes(k))) throw Error();
    // "unknown" is a CLI option, never a public assignment value.
    if (marker.input?.blocks?.some(block=>block?.tasks?.some(task=>task?.obligation==='unknown'))) {
      throw new Stop('В блоке HAOS замените "obligation": "unknown" на "obligation": null во всех заданиях с неизвестной обязательностью.');
    }
    const {decode}=await import('../homework/materials.mjs');
    const {publicChecklist}=await import('../homework/publish.mjs');
    const base=date.slice(8)+'.'+date.slice(5,7)+'.'+date.slice(2,4);
    const decoded=decode(describe('students/'+studentId+'/tex_docs/'+base+'.tex'),tex);
    if (!isDeepStrictEqual(publicChecklist(marker.input),marker.input) ||
        !isDeepStrictEqual(decoded.value,marker.input)) throw Error();
  } catch (error) {
    if (error instanceof Stop) throw error;
    if (['order','statement','count'].includes(error.message)) {
      throw new Stop('В HAOS и тренировочном блоке различаются количество, порядок или текст заданий.');
    }
    throw new Stop('Публичный блок HAOS не прошёл проверку. Сверьте его с тренировочными заданиями.');
  }
}

function journal(root) {
  const folder=path.join(git(root,'rev-parse','--absolute-git-dir'),'teacher-publications');
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const file=path.join(folder,pilot+'.json');
  return {
    load:()=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null,
    save(job){
      const tmp=file+'.'+process.pid+'.tmp';
      fs.writeFileSync(tmp,JSON.stringify(job),{mode:0o600});
      fs.renameSync(tmp,file);
    }
  };
}

// Keep the original journal path for resumable jobs across all cabinets. Store references only, never uploads or credentials.
export function publisher(root,api,{sync=syncMain,stage=stageLesson,store=journal(root),wait=delay,tries=90}={}) {
  let job=store.load(),draft,active=false;
  const snapshot=()=>job?{...job,active,pr:job.number?'https://github.com/'+repo+'/pull/'+job.number:null}:null;
  const save=()=>store.save(job);
  function update(state,message) {Object.assign(job,{state,message});save();}
  async function run(candidate) {
    try {
      if (!job.number) {
        const {files}=stage({...candidate.input,expectedId:candidate.id});
        update('upload','Загружаю проверенные файлы в отдельную ветку…');
        await openPull(api,job,files,save);
      }
      if (!job.merge) {
        update('ci','Ожидаю проверки GitHub. После их прохождения PR будет объединён автоматически.');
        for (let i=0;i<tries;i++) {
          const merged=await checkAndMerge(api,job);
          if (merged) {job.merge=merged;save();break;}
          await wait(15000);
        }
        if (!job.merge) throw new Stop('Проверки ещё не завершились. Можно продолжить отслеживание.');
      }
      update('delivery','Занятие в main. Проверяю доставку и обработку HAOS.');
      for (let i=0;i<tries;i++) {
        [job.delivery,job.haos]=await Promise.all(['deploy-student-static','haos-materials'].map(w=>afterMerge(api,job.merge,w)));
        save();
        if (![job.delivery,job.haos].includes('waiting')) break;
        await wait(15000);
      }
      update('merged',job.delivery==='success'?'GitHub подтвердил выгрузку на сервер.':'Занятие в main. Выгрузка на сервер не подтверждена.');
    } catch (e) {
      update('paused',e instanceof Stop?e.message:'Связь с GitHub или сборка прервалась. Проверьте подключение и повторите проверку.');
    } finally {active=false;}
  }
  function launch(candidate) {
    active=true;
    run(candidate).catch(()=>{active=false;job.state='paused';job.message='Не удалось сохранить журнал операции.';});
    return snapshot();
  }
  return {
    snapshot,
    async preview(input) {
      if (active) throw new Stop('Дождитесь завершения текущей операции.');
      const baseRef=await sync(root,api);
      const params={...input,repository:root,baseRef};
      const {summary}=stage(params);
      if (summary.repeated) {draft=null;return summary;}
      await validatePublic(input.tex,summary.date,summary.studentId);
      clearTimeout(draft?.timer);
      const timer=setTimeout(()=>{if (draft?.timer===timer) draft=null;},15*60*1000);
      timer.unref();
      draft={input:params,id:summary.id,summary,timer,expires:Date.now()+900000};
      return {...summary,canPublish:true};
    },
    publish(id,confirmed) {
      if (confirmed!==true || !/^[a-f0-9]{64}$/.test(id)) throw new Stop('Подтвердите публикацию проверенного комплекта.');
      if (job?.id===id && (active||job.merge)) return snapshot();
      if (active) throw new Stop('Идёт другая публикация.');
      if (!draft || id!==draft.id || draft.expires<Date.now()) throw new Stop('Предпросмотр устарел. Повторите проверку.');
      const candidate=draft;
      clearTimeout(draft.timer);
      draft=null;
      const {date,baseSha}=candidate.summary;
      const studentId=candidate.summary.studentId||candidate.input.student;
      job={id,date,studentId,baseSha,branch:'teacher-pdf/'+studentId+'/'+date+'-'+id.slice(0,16)};
      update('prepare','Повторно сверяю файлы и версию кабинета…');
      return launch(candidate);
    },
    resume(id) {
      if (!job || job.id!==id || !job.number || !job.head) throw new Stop('Сначала повторите проверку файлов.');
      if (active) return snapshot();
      return launch();
    }
  };
}

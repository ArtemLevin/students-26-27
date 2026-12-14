import {inputIdentity} from './analytics.mjs';
import {update,blob} from './live.mjs';
import {match} from './verdicts.mjs';
import {describe,parseMarker,sourceDate} from './source.mjs';

// Cache immutable blobs across refreshes. A failed request never replaces a
// complete snapshot. Storage is optional (private mode, quota or browser policy).
async function read(sha){
  const key='/cache/'+sha;
  let cache;
  try{
    cache=await caches.open('haos-blobs-1');
    const hit=await cache.match(key);
    if(hit)return hit.text();
  }catch{}
  const text=await blob(sha);
  try{await cache?.put(key,new Response(text));}catch{}
  return text;
}
export async function connect(receive,mode,button){
  let current=await (await fetch('./baseline.json')).json();
  const embedded=inputIdentity(current);
  const freshness=document.getElementById('freshness');
  let cache,lastCheck=0;
  const key='/cache/snapshot-'+current.revision;
  try{
    cache=await caches.open('haos-view-1');
    const saved=await cache.match(key);
    if(saved)current=await saved.json();
  }catch{}
  receive(current);
  const time=()=>new Date(current.checked).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Moscow'})+' МСК';
  async function sync(){
    if(button.disabled)return;
    lastCheck=Date.now();
    button.disabled=true;
    mode.textContent='Сверка с GitHub…';
    try{
      const next=await update(current,match,read,null,{describe,parseMarker,sourceDate});
      next.checked=Date.now();
      if(next.revision!==current.revision){
        if(JSON.stringify(next.versions)!==JSON.stringify(current.versions)||
          JSON.stringify(next.materials)!==JSON.stringify(current.materials))receive(next);
        try{await cache?.put(key,new Response(JSON.stringify(next)));}catch{}
      }
      current=next;
      freshness.textContent=embedded===inputIdentity(next)?'Встроенные источники совпадают с main.':
        'Встроенная копия устарела. Показаны данные из main. Для работы без сети скачайте обновлённый файл.';
      mode.textContent='Сверено · '+time();
      mode.title='GitHub main · '+current.revision.slice(0,8)+' · интервал 90 с';
    }catch(error){
      freshness.textContent='Не удалось сверить с main. Показаны последние доступные данные.';
      mode.textContent=(/403|429/.test(error.message)?'Лимит GitHub':'Нет синхронизации')+' · данные на '+time();
      mode.title='Сохранена предыдущая версия. Проверка повторится автоматически.';
    }finally{button.disabled=false;}
  }
  button.onclick=sync;
  const check=()=>{if(!document.hidden&&Date.now()-lastCheck>=90000)sync();};
  document.addEventListener('visibilitychange',check);
  window.addEventListener('online',sync);
  setInterval(check,5000);
  await sync();
}

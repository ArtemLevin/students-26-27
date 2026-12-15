// Local server and inert, in-memory exports share the plain text renderer.
export function statement(text){
  const node=document.createElement('p');
  node.textContent=text;
  return node;
}
export async function start(receive,mode,button){
  if(globalThis.HAOS_SNAPSHOT){
    receive(globalThis.HAOS_SNAPSHOT.data);
    button.hidden=true;
    mode.textContent='Снимок · '+globalThis.HAOS_SNAPSHOT.date;
    return;
  }
  const token=location.hash.slice(1);
  history.replaceState(null,'','/');
  async function refresh(){
    button.disabled=true;
    try{
      const response=await fetch('/overview',{headers:{Authorization:'Bearer '+token}});
      if(!response.ok)throw Error();
      receive(await response.json());
    }catch{
      document.getElementById('info').textContent='Проверьте папку students и откройте полную ссылку из терминала.';
    }finally{button.disabled=false;}
  }
  button.onclick=refresh;
  await refresh();
}

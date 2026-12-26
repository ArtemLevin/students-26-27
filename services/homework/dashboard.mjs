import { operations } from './operations.mjs';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync,writeFileSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './persistence/store.mjs';
import { overview } from './overview.mjs';
import { sample } from './demo.mjs';

const asset=file=>readFileSync(new URL('./ui/'+file,import.meta.url),'utf8');

// This exporter has no path to a database. It can only embed the bundled example.
export function offlineDemo() {
  const script=asset('aggregate.mjs').replace(/^export /gm,'')+'\n'+
    asset('dashboard.mjs').replace(/^import .*$/m,'');
  return asset('index.html').replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+asset('style.css')+'</style>')
    .replace('<script type="module" src="dashboard.mjs"></script>',()=>
      '<script>globalThis.HAOS_DEMO='+JSON.stringify(sample()).replaceAll('<','\\u003c')+';\n'+script+'</script>');
}


// A snapshot is an explicit teacher-only export, never a route on the server.
// Keep the original synthetic demo isolated from all student inputs.
export function folderSnapshot(data,date){
  const script=['aggregate.mjs','analytics.mjs','plans.mjs','runtime.mjs','folders.mjs'].map(file=>
    asset(file).replace(/^export /gm,'').replace(/^import .*$/gm,'')).join('\n');
  const payload=JSON.stringify({data,date}).replaceAll('<','\\u003c');
  const policy="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
  return asset('folders.html').replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="'+policy+'">')
    .replace('<script type="module" src="folders.mjs"></script>',()=>
      '<script>globalThis.HAOS_SNAPSHOT='+payload+';\n'+script+'</script>');
}

export async function serve(readData,folders=false) {
  const token=randomBytes(32).toString('hex');
  const files=new Map([['/',[folders?'folders.html':'index.html','text/html']],['/style.css',['style.css','text/css']],
    ['/dashboard.mjs',['dashboard.mjs','text/javascript']],['/aggregate.mjs',['aggregate.mjs','text/javascript']]]);
  if(folders) for(const name of ['folders.mjs','analytics.mjs','plans.mjs','runtime.mjs'])
    files.set('/'+name,[name,'text/javascript']);
  const server=createServer((req,res)=>{
    const host='127.0.0.1:'+server.address().port;
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    function reject(code){res.writeHead(code);res.end();}
    if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host))
      return reject(403);
    if(req.method!=='GET') return reject(405);
    try {
      if(req.url==='/overview'){
        if(req.headers.authorization!=='Bearer '+token) return reject(401);
        const body=JSON.stringify(readData());
        res.setHeader('Content-Type','application/json; charset=utf-8');
        res.end(body);
      } else {
        const file=files.get(req.url);
        if(!file) return reject(404);
        res.setHeader('Content-Type',file[1]+'; charset=utf-8');
        res.end(asset(file[0]));
      }
    } catch { reject(503); }
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  return {server,url:'http://127.0.0.1:'+server.address().port+'/#'+token};
}

async function start(){
  if(process.argv[2]==='--export-folders' && [4,5].includes(process.argv.length)){
    const root=resolve(process.argv[4]??fileURLToPath(new URL('../../students/',import.meta.url)));
    const date=new Date().toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'});
    writeFileSync(process.argv[3],folderSnapshot(operations(root),date),{flag:'wx',mode:0o600});
    return;
  }
  if(process.argv[2]==='--export-demo'){
    writeFileSync(process.argv[3],offlineDemo(),{flag:'wx'});
    return;
  }
  if(process.argv[2]==='--demo'){
    console.log((await serve(sample)).url);
    return;
  }
  if(process.argv[2]==='--folders' && process.argv.length<=4){
    const root=resolve(process.argv[3]??fileURLToPath(new URL('../../students/',import.meta.url)));
    console.log((await serve(()=>operations(root),true)).url);
    return;
  }
  if(process.argv[2] || !process.env.HAOS_HOME) throw Error();
  const home=process.env.HAOS_HOME;
  const store=openStore(home,{readOnly:true});
  // Preserve the selected pupil across refreshes even after historical imports.
  const people=new Map();
  const result=await serve(()=>{
    let names={};
    try {names=JSON.parse(readFileSync(join(home,'names.json'),'utf8').replace(/^\uFEFF/,''));}
    catch (e){if(e.code!=='ENOENT') throw e;}
    return overview(store.dashboardSource(),new Date().toISOString(),names,process.env.HAOS_ZONE,people);
  });
  result.server.once('close',store.close);
  console.log(result.url);
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url))
  start().catch(()=>{console.error('Не удалось запустить дашборд. Проверьте HAOS_HOME, версию базы и параметры запуска.');process.exitCode=1;});

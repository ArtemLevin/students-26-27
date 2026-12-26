import {snapshot,choices} from './curriculum.mjs';
import {roster,updateRoster,directory,cabinetRoot,baseRoot} from './roster.mjs';
import {programs} from './programs.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';

import {previewLesson} from './lesson-input.mjs';
import {github,Stop} from './github.mjs';
import {publisher} from './publication.mjs';
import {inspectReview} from './review.mjs';
import {stageLesson,available,context,reviewLessons} from './lesson-stage.mjs';

const home = fileURLToPath(new URL('../../',import.meta.url));

const secret = ()=>randomBytes(32).toString('hex');
const types = new Map(Object.entries({html:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',
  json:'application/json',pdf:'application/pdf',tex:'text/plain',png:'image/png',svg:'image/svg+xml',
  jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',woff2:'font/woff2',woff:'font/woff',avif:'image/avif'}));

function respond(res,status,data,type='application/json') {
  res.writeHead(status,{'Content-Type':type+'; charset=utf-8'});
  res.end(type==='application/json'?JSON.stringify(data):data);
}
function reject(res,status,error='Доступ закрыт') { respond(res,status,{error}); }
async function listen(handler) {
  const server = http.createServer({requestTimeout:60000},async (req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    const host = '127.0.0.1:'+server.address().port;
    if (req.headers.host !== host) return reject(res,403);
    try { await handler(req,res,'http://'+host); }
    catch {
      if (!res.headersSent) reject(res,400,'Проверьте запрос и файлы');
      else res.destroy();
    }
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  return {url:'http://127.0.0.1:'+server.address().port,close(){server.close();server.closeAllConnections();}};
}

// Keep existing student pages on a separate origin with no teacher API or shared asset root.
function studentReader(root,prefix) {
  return (req,res)=>{
    if (req.method!=='GET'||!req.url.startsWith(prefix)) return reject(res,404);
    const relative = decodeURIComponent(req.url.slice(prefix.length).split('?')[0]);
    const type = types.get(path.extname(relative).slice(1).toLowerCase());
    if (!type || /[\\:\0]/.test(relative) || relative.split('/').some(s=>s.startsWith('.')) ||
        !/^(?:design-system\/[a-z-]+\.css$|shared\/(?:student-dashboard|practice)\/|students\/[a-z0-9_]+\/(?:chemistry\/)?(?:(?:site|pdf_docs|tex_docs|review_docs|images)\/|student-contract\.json$))/.test(relative)) return reject(res,404);
    const id=relative.split('/')[1];
    let base=relative.startsWith('students/')?cabinetRoot(root,id):root;
    if(base!==root&&!fs.existsSync(path.join(base,relative)))base=baseRoot(root,id);
    const file = path.join(base,relative);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile() ||
        path.relative(base,fs.realpathSync(file)).split(path.sep).join('/')!==relative) return reject(res,404);
    // PDF viewers and lesson frames need same-origin embedding.
    res.setHeader('X-Frame-Options','SAMEORIGIN');
    res.writeHead(200,{'Content-Type':type});
    fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  };
}

async function uploads(req,limit) {
  if (!/^multipart\/form-data;/i.test(req.headers['content-type']||'')) throw Error();
  const chunks=[];
  let size=0;
  for await (const chunk of req) {
    size+=chunk.length;
    if (size>limit) throw Error();
    chunks.push(chunk);
  }
  const data = await new Response(Buffer.concat(chunks),{headers:{'Content-Type':req.headers['content-type']}}).formData();
  const keys = [...data.keys()];
  if (new Set(keys).size!==keys.length || keys.some(k=>!['kind','student','tex','pdf','form','confirmed','allowEmpty','practice'].includes(k))) throw Error();
  return data;
}
async function bytes(data,key,max) {
  const file = data.get(key);
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith('.'+key) || !file.size || file.size>max) throw Error();
  return Buffer.from(await file.arrayBuffer());
}

export async function startTeacher(repository=home,publication=null) {
  const root = fs.realpathSync(repository);
  const asset = name=>fs.readFileSync(path.join(home,'teacher',name),'utf8');
  const prefix='/'+secret()+'/';
  const reader = await listen(studentReader(root,prefix));
  const cookie = 'atlas_'+secret().slice(0,12)+'='+secret(), csrf=secret();
  let launch = '/start/'+secret();
  const start = launch;
  const handler = async (req,res,origin)=>{
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    if (req.method==='GET' && req.url===launch) {
      launch=null;
      res.writeHead(303,{'Set-Cookie':cookie+'; Path=/teacher/; HttpOnly; SameSite=Strict',Location:'/teacher/'});
      return res.end();
    }
    if (!(req.headers.cookie||'').split(/;\s*/).includes(cookie)) return reject(res,403);
    if (req.method==='GET') {
      if (req.url==='/teacher/') {
        const html=directory(root,asset('index.html')).replaceAll('../students/',reader.url+prefix+'students/')
          .replace('</head>','<meta name="atlas-session" content="'+csrf+'"><link rel="stylesheet" href="./lesson.css"><script defer src="./lesson.js"></script><script defer src="./roster.js"></script></head>')
          .replace('</body>',()=>asset('lesson.html')+asset('roster.html')+'</body>');
        return respond(res,200,html,'text/html');
      }
      if (/^\/teacher\/(app\.js|roster\.js|style\.css|lesson\.(js|css))$/.test(req.url)) {
        return respond(res,200,asset(req.url.slice(9)),types.get(path.extname(req.url).slice(1)));
      }
      if(req.url.startsWith('/teacher/api/roster?')){
        const id=new URL(req.url,origin).searchParams.get('student');
        if(!available(id,root))return reject(res,422,'Кабинет не найден.');
        const visible=cabinetRoot(root,id);
        const {contract,groups,revision,subject,profile}=snapshot(visible,id);
        const pending=visible!==baseRoot(root,id)?profile?.version:null;
        return respond(res,200,{programs:choices({subject,groups}),current:{id,subject,revision,pending,program:contract.program,
          name:contract.studentName,grade:profile?.grade??Number(contract.program.match(/(\d+) класс/)?.[1]||(/ОГЭ/.test(contract.program)?9:11)),
          groups:groups.map(g=>({id:g.id,name:g.name,history:g.history,items:g.items.map(({id,title})=>({id,title}))}))}});
      }
      if(req.url==='/teacher/api/roster'){
        const {archive}=roster(root,asset('index.html'));
        return respond(res,200,{programs,archive});
      }
      if (req.url==='/teacher/api/job' && publication) return respond(res,200,{job:publication.snapshot()});
      if (req.url==='/teacher/api/catalog'||req.url.startsWith('/teacher/api/catalog?')) {
        const studentId=new URL(req.url,origin).searchParams.get('student')??'filipp_luzianin';
        if(!available(studentId,root))return reject(res,422,'Неизвестный кабинет');
        const {catalog,practice,subject}=context(cabinetRoot(root,studentId),studentId);
        const skills=catalog.data.groups.filter(g=>!g.history).flatMap(g=>g.items.map(({id,title})=>({id,title,group:g.name})));
        let lessons;
        if(new URL(req.url,origin).searchParams.get('kind')==='review'){
          try{lessons=await publication?.reviewLessonsFor?.(studentId);}catch{}
          lessons??=reviewLessons(root,studentId);
        }
        return respond(res,200,{studentId,skills,practice,subject,lessons,enabled:!!publication});
      }
      return reject(res,404);
    }
    if (req.method!=='POST'||req.headers.origin!==origin||req.headers['x-atlas-session']!==csrf) return reject(res,403);
    if(req.url==='/teacher/api/roster'){
      if(req.headers['content-type']!=='application/json'||!(Number(req.headers['content-length'])<=131072))return reject(res,400);
      const chunks=[];
      for await(const part of req)chunks.push(part);
      const body=JSON.parse(Buffer.concat(chunks).toString());
      if(body.confirmed!==true)return reject(res,400,'Подтвердите действие.');
      try{
        updateRoster(root,asset('index.html'),body);
        return respond(res,200,{ok:true});
      }catch(e){return reject(res,409,/^[А-ЯЁ]/.test(e.message)?e.message:'Обновите список и повторите действие.');}
    }
    if (publication && ['/teacher/api/publish','/teacher/api/resume'].includes(req.url)) {
      if (!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'') ||
          !(Number(req.headers['content-length'])<=512)) return reject(res,400,'Неверный формат подтверждения');
      const chunks=[];
      for await (const chunk of req) chunks.push(chunk);
      const {id,confirmed}=JSON.parse(Buffer.concat(chunks).toString());
      try {
        if (typeof id!=='string' || confirmed!==true) return reject(res,400,'Подтвердите действие');
        const job=req.url.endsWith('/publish')?publication.publish(id,confirmed):publication.resume(id);
        return respond(res,202,{job});
      } catch (e) {return reject(res,409,e instanceof Stop?e.message:'Проверьте журнал публикации');}
    }
    const scan=req.url==='/teacher/api/inspect';
    if (!scan && req.url!=='/teacher/api/preview') return reject(res,404);
    const limit=scan?25100000:75500000;
    if (Number(req.headers['content-length'])>limit) return reject(res,413,'Слишком большой файл');
    const data=await uploads(req,limit);
    const studentId=data.get('student');
    if (!available(studentId,root)) return reject(res,422,'Этот кабинет пока недоступен');
    const tex=await bytes(data,'tex',25000000);
    try {
      const kind=data.get('kind')??'lesson';
      if(!['lesson','review'].includes(kind))return reject(res,422,'Неизвестный тип материала');
      if(scan&&kind==='review')return respond(res,200,inspectReview(tex,context(cabinetRoot(root,studentId),studentId)));
      if (scan) return respond(res,200,previewLesson(tex,context(cabinetRoot(root,studentId),studentId)));
      const form=JSON.parse(data.get('form'));
      const pdf=await bytes(data,'pdf',50000000);
      const confirmation={practice:data.get('practice'),confirmed:data.get('confirmed')==='true',allowEmpty:data.get('allowEmpty')==='true'};
      const input={repository:root,kind,student:studentId,tex,pdf,form,confirmation};
      if (publication) {
        try {return respond(res,200,await publication.preview(input));}
        catch (e) {
          if (e instanceof Stop) throw e;
          const {summary}=stageLesson(input);
          return respond(res,200,{...summary,offline:true});
        }
      }
      const {summary}=stageLesson(input);
      return respond(res,200,summary);
    } catch (e) {
      // Keep subprocess output, local paths and raw document fragments out of responses.
      const error=/^[А-ЯЁ][^\r\n]{1,160}$/u.test(e.message)?e.message:
        'Сборка остановлена. Проверьте формат файлов, Git, pdfinfo и данные занятия.';
      return reject(res,422,error);
    }
  };
  try {
    const teacher=await listen(handler);
    return {url:teacher.url+start,close(){teacher.close();reader.close();}};
  } catch (e) {reader.close();throw e;}
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url) {
  const token=process.argv.includes('--publish') && process.env.TEACHER_GITHUB_TOKEN?.trim();
  delete process.env.TEACHER_GITHUB_TOKEN;
  const app=await startTeacher(home,token?publisher(home,github(token)):null);
  console.log(token?'Доступна публикация в GitHub после подтверждения.':'Режим локальной проверки без публикации.');
  console.log('Одноразовая ссылка для входа на этом компьютере\n'+app.url+'\nДля завершения нажмите Ctrl+C');
  if (process.platform==='win32' && !process.argv.includes('--no-open')) {
    spawn('explorer.exe',[app.url],{stdio:'ignore'}).on('error',()=>console.log('Откройте ссылку вручную.'));
  }
  process.once('SIGINT',()=>app.close());
}

// Browser regression for native MathML. Full inventory is sharded in CI.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {audit,changedPaths} from './mathml-css-guard.mjs';

const root=process.cwd();
const playwright=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const changed=changedPaths(root,process.env.MATHML_BASE_SHA);
const {mathPages}=audit(root);
const scope=[...(changed||[])];
const full=process.argv.includes('--all')||!changed||scope.some(f=>f.startsWith('pipeline/student/publish/')||f==='.github/workflows/mathml-layout-regression.yml'||(/^(shared|design-system)\//.test(f)&&/\.(css|js|mjs)$/i.test(f)));
const impactedStudents=new Set(scope.filter(f=>/^students\/[^/]+\//.test(f)&&/\.(css|js|mjs)$/i.test(f)&&!f.includes('/tests/')&&!f.endsWith('/lesson-registry.js')).map(f=>f.split('/')[1]));
const changedHtml=scope.filter(f=>/^students\/[^/]+\//.test(f)&&/\.html$/i.test(f)&&fs.existsSync(path.join(root,f)));
const candidates=[...new Set([...mathPages.filter(f=>full||changed?.has(f)||impactedStudents.has(f.split('/')[1])),...changedHtml])].sort();
const shard=Number(process.env.MATHML_SHARD||0),total=Number(process.env.MATHML_SHARDS||1);
const files=candidates.filter((_,i)=>i%total===shard);
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
  let target;try{target=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));}catch{res.writeHead(400).end();return;}
  if(!target.startsWith(root+path.sep)||!fs.existsSync(target)||!fs.statSync(target).isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':mime[path.extname(target)]||'application/octet-stream'});
  fs.createReadStream(target).pipe(res);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const report={shard,total,full,files:files.length,checks:0,mathRoots:0,findings:[],blocking:[]};
function inspectMath(){
  const findings=[],roots=[...document.querySelectorAll('math')];
  const structural='mrow,mi,mn,mo,mtext,mspace,mfrac,msqrt,mroot,msup,msub,msubsup,mover,munder,munderover,mpadded,mphantom,mmultiscripts,semantics';
  for(let i=0;i<roots.length;i++){
    const math=roots[i];
    for(const el of [math,...math.querySelectorAll(structural)]){
      const style=getComputedStyle(el),display=style.display;
      if(display==='none'||!el.getClientRects().length)continue;
      if(el.namespaceURI!=='http://www.w3.org/1998/Math/MathML'||!display.split(/\s+/).includes('math')){
        findings.push({index:i,tag:el.localName,display,text:el.textContent.slice(0,100),kind:'non-native-display'});
        break;
      }
    }
  }
  return {count:roots.length,findings};
}
const browser=await playwright.chromium.launch({headless:true});
try{
  const context=await browser.newContext({serviceWorkers:'block'});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')||route.request().url().startsWith('data:')?route.continue():route.abort());
  const page=await context.newPage();
  // Negative control: the historical rule must be caught. Positive control:
  // use the native display mode and prove sibling tokens share a row.
  await page.setContent('<style>.eq math{display:block;width:max-content}</style><div class="eq"><math><mi>x</mi><mo>+</mo><msup><mi>x</mi><mn>2</mn></msup><mo>=</mo><mn>1</mn></math></div>');
  assert.ok((await page.evaluate(inspectMath)).findings.length,'negative control: collapsed MathML must be rejected');
  await page.setContent('<style>.eq{overflow-x:auto}.eq math{font-size:1.3rem}</style><div class="eq"><math><mi>x</mi><mo>+</mo><msup><mi>x</mi><mn>2</mn></msup><mo>=</mo><mn>1</mn></math></div>');
  assert.equal((await page.evaluate(inspectMath)).findings.length,0);
  assert.ok(await page.locator('math').evaluate(el=>el.children[1].getBoundingClientRect().left>el.children[0].getBoundingClientRect().left),'positive control: formula tokens must progress horizontally');
  for(const file of files){
    for(const width of [390,1440]){
      try{
        await page.setViewportSize({width,height:900});
        await page.goto(origin+'/'+file.split('/').map(encodeURIComponent).join('/'),{waitUntil:'domcontentloaded',timeout:15000});
        for(const theme of ['light','dark']){
          await page.evaluate(t=>{document.documentElement.dataset.theme=t;},theme);
          await page.emulateMedia({colorScheme:theme});
          const result=await page.evaluate(inspectMath);
          report.checks++;report.mathRoots+=result.count;
          for(const finding of result.findings)report.findings.push({file,width,theme,...finding});
        }
      }catch(error){report.findings.push({file,width,kind:'navigation-error',error:String(error)});}
    }
  }
  // Every inspected page is a release gate. Scope includes all changed pages,
  // affected student sites, and the full inventory for shared/tooling changes.
  report.blocking=report.findings;
  console.log(JSON.stringify(report,null,2));
  if(report.blocking.length)process.exitCode=1;
}finally{
  await browser.close();await new Promise(resolve=>server.close(resolve));
  fs.mkdirSync('mathml-audit',{recursive:true});
  fs.writeFileSync('mathml-audit/browser-'+shard+'.json',JSON.stringify(report,null,2)+'\n');
}

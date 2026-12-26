// Exercise the local navigator with the runner's installed ChromeDriver. No npm dependencies.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {page} from '../services/teacher/test-pdf.mjs';
import {startTeacher} from '../services/teacher/server.mjs';

const available = spawnSync('chromedriver',['--version']).status===0;
test('preview in the local teacher navigator on desktop and a narrow screen',
  {skip:available?false:'ChromeDriver is unavailable',timeout:90000},async t=>{
  const app=await startTeacher();
  t.after(()=>app.close());
  const driver=spawn('chromedriver',['--port=0'],{stdio:['ignore','pipe','inherit']});
  t.after(()=>driver.kill());
  let log='';
  while(!log.match(/started successfully on port (\d+)/i)) {
    const [chunk]=await once(driver.stdout,'data');
    log+=chunk;
  }
  const base='http://127.0.0.1:'+log.match(/started successfully on port (\d+)/i)[1];
  async function send(route,body,method='POST') {
    const response=await fetch(base+route,{method,headers:{'Content-Type':'application/json'},
      body:body===undefined?undefined:JSON.stringify(body)});
    const {value}=await response.json();
    if (!response.ok) throw Error(value.message);
    return value;
  }
  const session=await send('/session',{capabilities:{alwaysMatch:{browserName:'chrome',
    'goog:chromeOptions':{args:['--headless=new','--window-size=1360,920','--disable-dev-shm-usage']}}}});
  const id='/session/'+session.sessionId;
  const js=script=>send(id+'/execute/sync',{script,args:[]});
  async function wait(condition) {
    for(let i=0;i<100;i++){
      if (await js('return '+condition)) return;
      await delay(150);
    }
    throw Error('UI timeout: '+condition+' '+await js("return document.querySelector('#ls-status')?.textContent"));
  }
  try {
    await send(id+'/url',{url:app.url});
    const count=await js(`return [...document.querySelectorAll('[data-card] a[href]')]
      .filter(a=>/\\/students\\/[a-z0-9_]+\\/site\\/index\\.html$/.test(a.pathname)).length`);
    assert.ok(count>=25);
    await js("document.querySelector('.section-head .ls-open').click()");
    await wait("document.querySelector('#lesson').open && !document.querySelector('#ls-fields').disabled");
    assert.equal(await js("return document.querySelector('#ls-student').options.length"),count);
    for(const id of ['nadya_klimenko','filipp_luzianin']){
      await js(`const s=document.querySelector('#ls-student');document.querySelector('#ls-title').value='test';
        s.value='${id}';s.dispatchEvent(new Event('change'));`);
      await wait("!document.querySelector('#ls-fields').disabled");
      assert.equal(await js("return document.querySelector('#ls-title').value"),'');
    }
    await js(`
      const data=new DataTransfer();
      const meta={version:1,studentId:'filipp_luzianin',lessonDate:'2099-12-20',title:'Путь и время',
        skills:[{competencyId:'phy9-kin-01-03',relation:'practiced',basis:'Задание 1'}]};
      data.items.add(new File(['% LESSON_METADATA_BEGIN\\n% '+JSON.stringify(meta)+'\\n% LESSON_METADATA_END'],'урок.tex'));
      data.items.add(new File(['%PDF-bad'],'урок.pdf'));
      document.querySelector('#ls-drop').dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:data}));
    `);
    await wait("!document.querySelector('#ls-run').disabled && !document.querySelector('#ls-fields').disabled");
    assert.equal(await js("return document.querySelector('#ls-title').value"),'Путь и время');
    assert.equal(await js("return document.querySelector('#ls-date').value"),'2099-12-20');
    await js("document.querySelector('#ls-run').click()");
    await wait("document.querySelector('#ls-status').dataset.error==='true'");
    await send(id+'/window/rect',{width:390,height:844});
    await js("document.querySelector('#ls-skills button').click()");
    assert.ok(await js("return document.querySelector('#ls-run').disabled"));
    await js("const s=document.querySelector('#ls-search'); s.value='траектор';s.dispatchEvent(new Event('input'));document.querySelector('#ls-results button').click()");
    assert.ok(await js("return document.querySelector('#ls-skills input').required"));
    assert.ok(await js("return ['#lesson','.ls-grid','#ls-form'].every(sel=>{const el=document.querySelector(sel);return el.scrollWidth<=el.clientWidth+1})"));
    if (spawnSync('pdfinfo',['-v']).status===0) {
      await js(`
        const basis=document.querySelector('#ls-skills input');
        basis.value='Страница 1';
        basis.dispatchEvent(new Event('input',{bubbles:true}));
        const data=new DataTransfer();
        const contents=Uint8Array.from(atob('${page().toString('base64')}'),x=>x.charCodeAt(0));
        data.items.add(new File([contents],'проверка.pdf',{type:'application/pdf'}));
        document.querySelector('#ls-drop').dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:data}));
      `);
      await wait("!document.querySelector('#ls-fields').disabled");
      await js("document.querySelector('#ls-run').click()");
      await wait("!document.querySelector('#ls-summary').hidden");
      assert.match(await js("return document.querySelector('#ls-summary').textContent"),/Проверка пройдена/);
      console.log('Validated PDF preview via HTTP');
    }
    await js("document.querySelector('#ls-reset').click()");
    assert.ok(await js("return document.querySelector('#ls-run').disabled && !document.querySelector('#ls-title').value"));
    await js("document.querySelector('#ls-close').click();document.querySelector('[data-slug=filipp_luzianin] .ls-review').click()");
    await wait("!document.querySelector('#ls-fields').disabled && document.querySelector('#ls-lesson').options.length>1");
    assert.ok(await js("return document.querySelector('#ls-lessonFields').hidden && !document.querySelector('#ls-reviewFields').hidden"));
    assert.equal(await js("return document.querySelectorAll('.ls-review').length"),count);
    assert.ok(await js("return document.querySelector('#ls-run').disabled && document.querySelector('#ls-form').scrollWidth<=document.querySelector('#ls-form').clientWidth+1"));
    // Exercise browser consent and the job display without connecting to GitHub.
    let sent=0;
    const fake=await startTeacher(undefined,{
      snapshot:()=>null,
      preview:async ({form})=>({id:'a'.repeat(64),canPublish:true,warnings:[],files:[],
        date:form.lessonDate,title:form.title,latest:form.lessonDate}),
      publish:(key,consent)=>{
        assert.equal(key,'a'.repeat(64));
        assert.equal(consent,true);
        sent++;
        return {state:'merged',message:'Готово',date:'2099-12-20',merge:'1'.repeat(40),
          delivery:'skipped',haos:'success',number:1,pr:'https://github.com/ArtemLevin/students-26-27/pull/1'};
      }
    });
    t.after(()=>fake.close());
    await send(id+'/url',{url:fake.url});
    await js("document.querySelector('.section-head .ls-open').click()");
    await wait("!document.querySelector('#ls-fields').disabled");
    await js(`
      const data=new DataTransfer();
      data.items.add(new File(['sample'],'lesson.tex'));
      const contents=Uint8Array.from(atob('${page().toString('base64')}'),x=>x.charCodeAt(0));
      data.items.add(new File([contents],'lesson.pdf',{type:'application/pdf'}));
      document.querySelector('#ls-drop').dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:data}));
    `);
    await wait("!document.querySelector('#ls-fields').disabled");
    await js("document.querySelector('#ls-title').value='Урок';document.querySelector('#ls-allow').click();document.querySelector('#ls-run').click()");
    await wait("!!document.querySelector('#ls-summary .ls-primary')");
    assert.ok(await js("return document.querySelector('#ls-summary .ls-primary').disabled"));
    assert.equal(sent,0);
    await js("document.querySelector('#ls-summary input').click();document.querySelector('#ls-summary .ls-primary').click()");
    await wait("document.querySelector('#ls-job').textContent.includes('В main')");
    assert.equal(sent,1);
    assert.match(await js("return document.querySelector('#ls-job').textContent"),/пропущено/);
  } finally {await send(id,undefined,'DELETE');}
});

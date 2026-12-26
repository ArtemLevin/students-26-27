(() => {
  'use strict';
  const by = id => document.getElementById('ls-'+id);
  const dialog = document.getElementById('lesson');
  let student,practice=false,review=false;
  const chooser=by('student');
  const names=new Map();
  const csrf = document.querySelector('meta[name=atlas-session]').content;
  const tabs = [...dialog.querySelectorAll('[data-pane]')];
  const files = {};
  const picked = new Map();
  let catalog=[], busy=false, url, validTex=false, dateTouched=false;

  function node(tag,text) {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  }
  function button(text,action) {
    const b=node('button',text);
    b.type='button';
    b.onclick=action;
    return b;
  }
  function message(text,error=false) {
    by('status').textContent=text;
    by('status').dataset.error=String(error);
  }
  function pane(name) {
    for (const tab of tabs) tab.setAttribute('aria-pressed',String(tab.dataset.pane===name));
    by('placeholder').hidden=!!files[name] || name==='summary';
    by('frame').hidden=name!=='pdf'||!files.pdf;
    by('source').hidden=name!=='tex'||!files.tex;
    by('summary').hidden=name!=='summary';
  }
  tabs.forEach(tab=>tab.onclick=()=>pane(tab.dataset.pane));
  function refresh() {
    chooser.disabled=busy;
    by('fields').disabled=busy||!catalog.length;
    by('practiceLabel').hidden=!practice||!picked.size;
    if(review){
      by('run').disabled=busy||!files.pdf||!validTex||!by('lesson').value;
      return;
    }
    by('run').disabled=busy || (practice&&picked.size&&!by('practice').value) || !files.pdf || !validTex || (!picked.size && !by('allow').checked);
    by('empty').hidden=!!picked.size;
  }
  function invalidate() {
    if (!tabs[2].disabled) {
      tabs[2].disabled=true;
      by('summary').replaceChildren();
      pane('pdf');
    }
    message('');
    refresh();
  }
  function today() {
    return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date());
  }
  async function request(endpoint,body) {
    const response=await fetch('./api/'+endpoint,body?
      {method:'POST',body,headers:{'X-Atlas-Session':csrf}}:{});
    const result=await response.json();
    if (!response.ok) throw Error(result.error||'Ошибка проверки');
    return result;
  }

  function search() {
    const needle=by('search').value.trim().toLowerCase().replaceAll('ё','е');
    const list=by('results');
    list.replaceChildren();
    for (const skill of catalog.filter(s=>!picked.has(s.id) &&
      [s.group,s.title,s.id].join(' ').toLowerCase().replaceAll('ё','е').includes(needle))) {
      list.append(button(skill.title,()=>{
        picked.set(skill.id,{competencyId:skill.id,relation:'practiced',basis:''});
        by('search').value='';
        by('allow').checked=false;
        renderSkills();
        invalidate();
        by('skills').lastElementChild.querySelector('input').focus();
      }));
    }
    if (!list.childElementCount) list.textContent='Совпадений нет';
  }
  by('search').oninput=search;
  by('search').onfocus=search;
  by('search').onkeydown=e=>{
    if (e.key==='Enter') {e.preventDefault();by('results').querySelector('button')?.click();}
    if (e.key==='Escape') {e.preventDefault();by('results').replaceChildren();}
  };
  by('search').onblur=()=>setTimeout(()=>{
    if (!by('results').contains(document.activeElement)) by('results').replaceChildren();
  },200);

  function renderSkills() {
    by('skills').replaceChildren();
    by('results').replaceChildren();
    for (const [id,item] of picked) {
      const row=node('div',''), top=node('div','');
      row.className='ls-skill';
      top.className='ls-skill-top';
      const title=catalog.find(s=>s.id===id)?.title||id;
      const remove=button('×',()=>{picked.delete(id);renderSkills();invalidate();});
      remove.setAttribute('aria-label','Убрать навык '+title);
      top.append(node('strong',title),remove);
      const select=node('select','');
      select.setAttribute('aria-label','Уровень работы с навыком');
      select.add(new Option('Затронули','touched'));
      select.add(new Option('Отрабатывали','practiced'));
      select.value=item.relation;
      select.onchange=()=>{item.relation=select.value;invalidate();};
      const basis=node('input','');
      basis.required=true;
      basis.maxLength=2000;
      basis.placeholder='Основание, например задание 2, стр. 3';
      basis.setAttribute('aria-label','Основание для отметки');
      basis.value=item.basis;
      basis.oninput=()=>{item.basis=basis.value;};
      row.append(top,select,basis);
      by('skills').append(row);
    }
    refresh();
  }
  by('date').oninput=()=>{dateTouched=true;};
  by('form').oninput=e=>{if(e.target!==by('search')) invalidate();};

  function choose(ext) {
    const picker=by('picker');
    picker.accept=ext;
    picker.multiple=ext.includes(',');
    picker.value='';
    picker.click();
  }
  by('drop').onclick=()=>choose('.pdf,.tex');
  for(const key of ['pdf','tex']) by(key).onclick=()=>choose('.'+key);
  by('picker').onchange=e=>loadFiles([...e.target.files]);
  dialog.ondragover=e=>{e.preventDefault();by('drop').classList.add('drag');};
  dialog.ondragleave=()=>by('drop').classList.remove('drag');
  dialog.ondrop=e=>{
    e.preventDefault();
    by('drop').classList.remove('drag');
    loadFiles([...e.dataTransfer.files]);
  };

  async function loadFiles(selected) {
    if (busy||!selected.length) return;
    const incoming={};
    for (const file of selected) {
      const key=file.name.match(/\.(tex|pdf)$/i)?.[1].toLowerCase();
      if (!key||incoming[key]||!file.size||file.size>(key==='tex'?25000000:50000000)) {
        return message('Выберите по одному PDF до 50 МБ и TeX до 25 МБ.',true);
      }
      incoming[key]=file;
    }
    busy=true;
    invalidate();
    try {
      if (incoming.pdf) {
        const pdf=incoming.pdf;
        if (await pdf.slice(0,5).text()!=='%PDF-') throw Error('Выберите корректный PDF.');
        if (url) URL.revokeObjectURL(url);
        url=URL.createObjectURL(pdf.slice(0,pdf.size,'application/pdf'));
        by('frame').src=url;
      }
      Object.assign(files,incoming);
      for (const [key,file] of Object.entries(incoming)) by(key).textContent=by(key).title=file.name;
      pane(files.pdf?'pdf':'tex');
      if (incoming.tex) {
        validTex=false;
        picked.clear();
        renderSkills();
        by('allow').checked=false;
        by('source').textContent=await files.tex.text();
        const body=new FormData();
        body.set('student',student);
        body.set('tex',files.tex);
        if(review)body.set('kind','review');
        const draft=await request('inspect',body);
        if(review){
          if(draft.lessonDate&&!by('lesson').value)by('lesson').value=draft.lessonDate;
          validTex=true;
          message('Ревью · попытка '+draft.attempt+'. Сверьте выбранное занятие и обе версии файла.');
          return;
        }
        if (draft.title) by('title').value=draft.title;
        else if (by('title').dataset.auto==='true') by('title').value='';
        by('title').dataset.auto=String(!!draft.title);
        if (!dateTouched) by('date').value=draft.lessonDate||today();
        for (const skill of draft.skills) picked.set(skill.competencyId,skill);
        renderSkills();
        validTex=true;
        message(draft.source==='manual'?'Заполните тему и выберите навыки вручную.':'Проверьте данные из TeX.');
      }
    } catch (e) {message(e.message,true);}
    finally {busy=false;refresh();}
  }
  by('title').oninput=()=>{by('title').dataset.auto='false';};

  // Only an opaque ID and explicit confirmation leave the browser at this point.
  let enabled=false, poll, publishing=false;
  async function sendAction(action,id) {
    const response=await fetch('./api/'+action,{method:'POST',
      headers:{'Content-Type':'application/json','X-Atlas-Session':csrf},body:JSON.stringify({id,confirmed:true})});
    const result=await response.json();
    if (!response.ok) throw Error(result.error||'Проверьте журнал операции');
    return result.job;
  }
  async function readJob() {
    try {renderJob((await request('job')).job);}
    catch {
      const area=by('job');
      area.hidden=false;
      area.replaceChildren(node('p','Статус недоступен. Проверьте соединение с локальным сервером.'),
        button('Обновить статус',readJob));
    }
  }
  function renderJob(job) {
    clearTimeout(poll);
    const area=by('job');
    area.hidden=!job;
    if (!job) return;
    const labels={waiting:'ожидание',success:'успешно',skipped:'пропущено',failed:'ошибка',unknown:'нет данных'};
    const date=job.date.split('-').reverse().join('.');
    area.replaceChildren(node('strong',(job.kind==='review'?'Ревью · ':'Публикация · ')+(names.get(job.studentId||'filipp_luzianin')||job.studentId)+' · '+date),node('p',job.message));
    if (job.number) {
      const link=node('a','Открыть PR #'+job.number);
      link.href=job.pr;
      link.target='_blank';
      link.rel='noopener noreferrer';
      area.append(link);
    }
    if (job.merge) area.append(node('p','В main · '+job.merge.slice(0,8)),
      node('p','Сервер — '+(labels[job.delivery]||'нет данных')+'. HAOS — '+(labels[job.haos]||'нет данных')+'.'));
    if (job.active) poll=setTimeout(readJob,3000);
    else if (job.number && (job.state!=='merged'||job.delivery!=='success'||job.haos!=='success')) {
      const resume=button(job.merge?'Обновить доставку':'Продолжить проверку и слияние',async()=>{
        resume.disabled=true;
        try {renderJob(await sendAction('resume',job.id));}
        catch(e) {resume.disabled=false;message(e.message,true);}
      });
      area.append(resume);
    } else if (!job.number && !job.active) area.append(node('p','Для повтора заново проверьте комплект.'));
  }
  function offerPublication(box,result) {
    const approve=node('input','');
    approve.type='checkbox';
    const label=node('label','');
    label.className='ls-check';
    label.append(approve,'Я проверил PDF и TeX. Оба файла можно открыть ученику, закрытых данных в них нет.');
    const submit=button(review?'Опубликовать ревью':'Опубликовать занятие',async()=>{
      if (!approve.checked || publishing) return;
      publishing=true;
      submit.disabled=true;
      busy=true;
      refresh();
      try {
        const job=await sendAction('publish',result.id);
        renderJob(job);
        label.remove();
        submit.remove();
        message('Отслеживание продолжится, пока работает локальный сервер.');
        by('job').scrollIntoView({block:'nearest'});
      } catch (e) {
        submit.disabled=false;
        message(e.message,true);
        await readJob();
      } finally {busy=false;publishing=false;refresh();}
    });
    submit.className='ls-primary';
    submit.disabled=true;
    approve.onchange=()=>{submit.disabled=!approve.checked||publishing;};
    box.append(node('p','GitHub создаст PR для выбранного кабинета. После успешных проверок сервис автоматически объединит его с main.'),label,submit);
  }

  function showResult(result) {
    const box=by('summary'), list=node('ul','');
    const date=s=>s.split('-').reverse().join('.');
    box.replaceChildren(node('h4',result.repeated?(review?'Это ревью уже опубликовано':'Занятие уже есть'):'Проверка пройдена'),
      node('strong',names.get(result.studentId)+' · '+date(result.date)+' · '+result.title));
    if(result.programChanged)list.append(node('li','Вместе с занятием будут опубликованы изменения программы и персональные навыки.'));
    if(result.newCabinet)list.append(node('li','Вместе с первым уроком будут опубликованы имя ученика, программа и новый кабинет.'));
    if(review)list.append(node('li','Попытка '+result.attempt+' · Заданий в чек-листе — '+result.tasks),
      node('li','Ссылка на PDF появится рядом с пособием. Дата урока и карта останутся прежними.'));
    else list.append(node('li','Последнее занятие в кабинете — '+date(result.latest)),
      node('li','Круговая и матричная карты проверены. Оценки освоения сохранены.'));
    for (const warning of result.warnings) list.append(node('li',warning));
    const details=node('details',''), paths=node('ul','');
    for (const f of result.files) paths.append(node('li',f.path));
    details.append(node('summary','Изменяемые файлы · '+result.files.length),paths);
    box.append(list,node('p','Это пробная сборка. Кабинет ученика остался без изменений.'),details);
    if (result.canPublish) offerPublication(box,result);
    else if (result.offline) box.append(node('p','Проверена локальная копия. Не удалось свериться с main. Проверьте подключение и доступ Git.'));
    else if (!enabled) box.append(node('p','Для отправки в GitHub запустите Start-Teacher-Publish.cmd.'));
    tabs[2].disabled=false;
    pane('summary');
    if (matchMedia('(max-width:800px)').matches) box.parentElement.scrollIntoView();
  }
  by('form').onsubmit=async e=>{
    e.preventDefault();
    if (busy||by('run').disabled) return;
    busy=true;
    invalidate();
    message(review?'Сверяю ревью с исходным чек-листом…':'Проверяю страницу, реестр и карты…');
    try {
      const body=new FormData();
      for (const [key,file] of Object.entries(files)) body.set(key,file);
      body.set('student',student);
      if(review){
        body.set('kind','review');
        body.set('form',JSON.stringify({lessonDate:by('lesson').value}));
      }else body.set('form',JSON.stringify({title:by('title').value,lessonDate:by('date').value,skills:[...picked.values()]}));
      body.set('confirmed','true');
      if(practice&&picked.size)body.set('practice',by('practice').value);
      body.set('allowEmpty',String(!picked.size && by('allow').checked));
      const result=await request('preview',body);
      showResult(result);
      message(result.canPublish?'Подтвердите публикацию во вкладке «Итог проверки».':'Проверка завершена.');
    } catch (e) {message(e.message,true);}
    finally {busy=false;refresh();}
  };

  async function open(id,nextReview=false) {
    if(busy)return;
    if(id!==student||nextReview!==review){
      review=nextReview;
      by('reviewFields').hidden=!review;
      by('lessonFields').hidden=review;
      by('lesson').required=review;
      by('title').required=by('date').required=!review;
      by('run').textContent=review?'Проверить ревью':'Проверить занятие';
      document.getElementById('lessonHeading').textContent=review?'Добавить ревью':'Добавить занятие';
      by('placeholder').querySelector('p').textContent=review?'Загрузите разбор работы в PDF и исходный TeX.':'Загрузите пособие, чтобы проверить страницы и исходник.';
      by('lesson').replaceChildren(new Option('Выберите занятие',''));
      student=id;
      chooser.value=id;
      catalog=[];
      practice=false;
      by('reset').onclick();
      by('results').replaceChildren();
    }
    if(!dialog.open)dialog.showModal();
    if (!catalog.length) {
      busy=true;
      by('date').value=today();
      pane('pdf');
      refresh();
      try {
        const response=await request('catalog?student='+encodeURIComponent(student)+(review?'&kind=review':''));
        if(response.studentId!==student)throw Error();
        if(review){
          for(const row of response.lessons)by('lesson').add(new Option(row.date.split('-').reverse().join('.')+' · '+row.title,row.date));
          if(!response.lessons.length)message('У ученика ещё нет опубликованных занятий.',true);
        }
        practice=!review&&response.practice;
        catalog=response.skills;
        enabled=response.enabled;
        if (enabled) await readJob();
      }
      catch {message('Не удалось получить каталог. Перезапустите кабинет.',true);}
      finally {busy=false;refresh();}
    }
  }
  by('reset').onclick=()=>{
    if (busy) return;
    by('form').reset();
    by('date').value=today();
    dateTouched=false;
    validTex=false;
    picked.clear();
    delete files.pdf;
    delete files.tex;
    by('source').textContent='';
    by('frame').removeAttribute('src');
    if (url) URL.revokeObjectURL(url);
    url=null;
    for (const key of ['pdf','tex']) {
      by(key).removeAttribute('title');
      by(key).textContent=key==='tex'?'+ TeX до 25 МБ':'+ PDF до 50 МБ';
    }
    renderSkills();
    invalidate();
    pane('pdf');
  };
  by('close').onclick=()=>dialog.close();
  by('practice').onchange=invalidate;
  chooser.onchange=()=>open(chooser.value,review);
  by('lesson').onchange=invalidate;
  for(const tile of document.querySelectorAll('[data-card]')){
    const ids=new Set();
    for(const a of tile.querySelectorAll('a[href]')){
      const id=a.pathname.match(/\/students\/([a-z0-9_]+)\/site\/index\.html$/)?.[1];
      if(id)ids.add(id);
    }
    for(const id of ids){
      const subject=tile.querySelector('a[href$="/students/'+id+'/site/index.html"]')?.dataset.subject||tile.dataset.managedSubject||(['filipp_luzianin','kiril_zinoviev_physics','volodia_khachaturian','sofya_luzianina'].includes(id)?'Физика':'Математика');
      const label=tile.dataset.name+' · '+subject;
      names.set(id,label);
      chooser.add(new Option(label,id));
      const add=button(ids.size>1?'+ Занятие · '+subject:'+ Добавить урок',()=>open(id));
      add.className='ls-open';
      const reviewButton=button(ids.size>1?'+ Ревью · '+subject:'+ Добавить ревью',()=>open(id,true));
      reviewButton.className='ls-open ls-review';
      const actions=node('div','');
      actions.dataset.cabinet=id;
      actions.dataset.subject=subject;
      actions.className='ls-actions';
      actions.append(add,reviewButton);
      tile.append(actions);
    }
  }
  const shortcut=button('+ Добавить занятие',()=>open(names.has(student)?student:names.has('filipp_luzianin')?'filipp_luzianin':chooser.value));
  shortcut.disabled=!names.size;
  shortcut.className='ls-open';
  document.querySelector('.section-head p').replaceWith(shortcut);
})();

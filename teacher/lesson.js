(() => {
  'use strict';
  const by = id => document.getElementById('ls-'+id);
  const dialog = document.getElementById('lesson');
  const student = 'filipp_luzianin';
  const tile = document.querySelector('[data-slug="'+student+'"]');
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
    by('fields').disabled=busy;
    by('run').disabled=busy || !files.pdf || !validTex || (!picked.size && !by('allow').checked);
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
        const draft=await request('inspect',body);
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

  function showResult(result) {
    const box=by('summary'), list=node('ul','');
    const date=s=>s.split('-').reverse().join('.');
    box.replaceChildren(node('h4',result.repeated?'Занятие уже есть':'Проверка пройдена'),
      node('strong',date(result.date)+' · '+result.title));
    list.append(node('li','Последнее занятие в кабинете — '+date(result.latest)),
      node('li','Круговая и матричная карты проверены. Оценки освоения сохранены.'));
    for (const warning of result.warnings) list.append(node('li',warning));
    const details=node('details',''), paths=node('ul','');
    for (const f of result.files) paths.append(node('li',f.path));
    details.append(node('summary','Изменяемые файлы · '+result.files.length),paths);
    box.append(list,node('p','Это пробная сборка. Кабинет ученика остался без изменений.'),details);
    tabs[2].disabled=false;
    pane('summary');
    if (matchMedia('(max-width:800px)').matches) box.parentElement.scrollIntoView();
  }
  by('form').onsubmit=async e=>{
    e.preventDefault();
    if (busy||by('run').disabled) return;
    busy=true;
    invalidate();
    message('Проверяю страницу, реестр и карты…');
    try {
      const body=new FormData();
      for (const [key,file] of Object.entries(files)) body.set(key,file);
      body.set('student',student);
      body.set('form',JSON.stringify({title:by('title').value,lessonDate:by('date').value,skills:[...picked.values()]}));
      body.set('confirmed','true');
      body.set('allowEmpty',String(!picked.size && by('allow').checked));
      showResult(await request('preview',body));
      message('Проверка завершена. Публикация отключена.');
    } catch (e) {message(e.message,true);}
    finally {busy=false;refresh();}
  };

  async function open() {
    dialog.showModal();
    if (!catalog.length) {
      busy=true;
      by('date').value=today();
      pane('pdf');
      refresh();
      try {catalog=(await request('catalog')).skills;}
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
  const add=button('+ Добавить занятие',open);
  add.className='ls-open';
  tile.append(add);
  const shortcut=button('+ Занятие · Филипп Лузянин',open);
  shortcut.className='ls-open';
  document.querySelector('.section-head p').replaceWith(shortcut);
})();

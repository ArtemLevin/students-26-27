(()=>{
  const by=id=>document.getElementById('roster'+(id?'-'+id:''));
  const dialog=by(''),form=by('form'),fields=form.elements,groups=by('groups');
  const make=(tag,label)=>{const el=document.createElement(tag);el.textContent=label;return el;};
  function button(label,fn){
    const b=make('button',label);
    b.type='button';b.onclick=fn;
    return b;
  }
  let programs=[],saving=false;
  async function save(data){
    if(saving)return;
    saving=true;
    try{
      const response=await fetch('./api/roster',{method:'POST',
        headers:{'Content-Type':'application/json','X-Atlas-Session':document.querySelector('[name="atlas-session"]').content},
        body:JSON.stringify({...data,confirmed:true})});
      if(!response.ok)throw Error((await response.json()).error);
      location.reload();
    }catch(error){
      if(dialog.open)by('error').textContent=error.message;
      else alert(error.message);
      saving=false;
    }
  }
  for(let n=5;n<=11;n++)fields.grade.add(new Option(n+' класс',n));
  let auto='';
  fields.studentName.oninput=()=>{
    if(fields.code.value!==auto&&fields.code.value)return;
    const letters='абвгдеёжзийклмнопрстуфхцчшщъыьэюя';
    const latin='a b v g d e yo zh z i y k l m n o p r s t u f kh ts ch sh shch - y - e yu ya'.split(' ');
    auto=fields.studentName.value.toLowerCase().replace(/[а-яё]/g,c=>latin[letters.indexOf(c)].replace('-',''))
      .replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,64);
    fields.code.value=auto;
  };
  let current,owner,program,oldItems=new Map(),requestId=0;
  const submit=form.querySelector('[type=submit]');
  const links=new Map();
  const custom=()=>by('custom').value.split('\n').map(s=>s.trim()).filter(Boolean);
  const items=()=>[...groups.querySelectorAll('li input:checked')];
  const chosen=()=>new Map(items().map(b=>[b.value,b.dataset.title]));
  const normalize=s=>s.toLowerCase().replaceAll('ё','е').trim();
  function transfer(selected){
    by('transfer').hidden=!current||program.key==='current';
    if(by('transfer').hidden)return;
    const automatic=[...selected.keys()].filter(id=>oldItems.has(id)).length;
    by('automatic').textContent=automatic+' общих кодов, связей вручную — '+links.size;
    by('links').replaceChildren();
    for(const [to,from] of links){
      const row=make('div','');row.className='roster-line';
      row.append(make('span',oldItems.get(from)+' → '+selected.get(to)),button('Убрать',()=>{links.delete(to);count();}));
      by('links').append(row);
    }
    const used=new Set(links.values());
    const from=by('from'),to=by('to');
    from.replaceChildren(new Option('Выберите прежний навык',''));
    to.replaceChildren(new Option('Выберите новый навык',''));
    for(const [id,title] of oldItems)if(!selected.has(id)&&!used.has(id))from.add(new Option(title+' · '+id,id));
    for(const [id,title] of selected)if(!oldItems.has(id)&&!links.has(id))to.add(new Option(title+' · '+id,id));
    by('link').disabled=true;
  }
  by('from').onchange=by('to').onchange=()=>by('link').disabled=!by('from').value||!by('to').value;
  by('link').onclick=()=>{links.set(by('to').value,by('from').value);count();};
  function count(){
    for(const row of groups.children){
      const list=row.querySelectorAll('li input'),n=row.querySelectorAll('li input:checked').length;
      const all=row.firstElementChild;
      all.checked=n===list.length;
      all.indeterminate=n>0&&n<list.length;
      row.querySelector('summary span').textContent=n+' / '+list.length;
    }
    const selected=chosen();
    for(const [to,from] of links)if(!selected.has(to)||selected.has(from))links.delete(to);
    transfer(selected);
    const total=selected.size+custom().length;
    by('count').textContent='Выбрано навыков · '+total;
    by('all').textContent=selected.size?'Снять все разделы':'Выбрать все разделы';
    submit.disabled=!total;
    by('error').textContent='';
  }
  by('custom').oninput=count;
  by('all').onclick=()=>{
    const check=!items().length;
    groups.querySelectorAll('li input').forEach(b=>b.checked=check);count();
  };
  function filter(){
    const query=normalize(by('search').value);
    let matches=0;
    for(const row of groups.children){
      const detail=row.querySelector('details');
      const whole=normalize(row.firstElementChild.getAttribute('aria-label')).includes(query);
      let found=false;
      for(const li of detail.querySelectorAll('li')){
        li.hidden=!whole&&!normalize(li.textContent).includes(query);
        if(!li.hidden)found=true;
      }
      row.hidden=!found;
      detail.open=!!query&&found;
      if(found)matches++;
    }
    by('matches').textContent=query?'Разделов найдено — '+matches+'. Верхняя галочка выбирает весь раздел.':'';
  }
  by('search').oninput=filter;
  by('search').onkeydown=event=>{if(event.key==='Enter')event.preventDefault();};
  function render(){
    links.clear();
    by('search').value='';
    by('matches').textContent='';
    groups.replaceChildren();
    program=fields.program.value==='current'?current:programs.find(p=>p.key===fields.program.value);
    for(const g of program.groups){
      const row=make('div',''),box=document.createElement('input'),detail=make('details','');
      box.type='checkbox';box.value=g.id;box.dataset.size=g.items.length;
      box.setAttribute('aria-label',g.name);
      const list=make('ul','');
      for(const item of g.items){
        const li=make('li',''),label=make('label',''),skill=document.createElement('input');
        skill.type='checkbox';skill.value=item.id;skill.checked=!g.optional&&!g.history;
        skill.dataset.title=item.title;skill.onchange=count;
        label.append(skill,make('span',item.title));li.append(label);list.append(li);
      }
      box.onchange=()=>{list.querySelectorAll('input').forEach(b=>b.checked=box.checked);count();};
      const summary=make('summary',g.name+' · ');summary.append(make('span',''));
      if(g.optional)summary.append(' · по выбору');
      detail.append(summary,list);row.append(box,detail);groups.append(row);
    }
    count();
  }
  function options(){
    fields.program.replaceChildren();
    if(current&&current.grade===Number(fields.grade.value))
      fields.program.add(new Option('Текущая · '+current.program,'current'));
    for(const p of programs)if(p.subject===fields.subject.value&&(!p.grade||p.grade===Number(fields.grade.value)))
      fields.program.add(new Option(p.label,p.key));
    if(owner)fields.code.value=owner+'_'+fields.subject.value;
    render();
  }
  fields.grade.onchange=fields.subject.onchange=options;
  fields.program.onchange=render;
  form.onsubmit=e=>{
    e.preventDefault();
    if(submit.disabled)return;
    if(current&&!confirm('Сохранить программу для '+current.name+'? Она будет опубликована с новым занятием.'))return;
    save({action:current?'edit':'add',owner,revision:current?.revision,name:fields.studentName.value.trim(),
      id:fields.code.value,key:fields.program.value,grade:Number(fields.grade.value),
      sections:[...groups.children].filter(row=>row.querySelector('li input:checked')).map(row=>row.firstElementChild.value),
      skills:items().map(b=>b.value),custom:custom(),links:[...links].map(([to,from])=>({to,from}))});
  };
  by('discard').onclick=()=>{
    if(current?.pending&&confirm('Вернуть программу из исходного кабинета? Локальные изменения программы будут отменены.'))
      save({action:'discard',id:current.id,version:current.pending});
  };
  async function open(archive=false,tile=null,student=null){
    const sequence=++requestId;
    owner=tile&&!student?tile.dataset.slug:undefined;
    by('title').textContent=archive?'Архив учеников':student?'Изменить программу':owner?'Добавить предмет':'Добавить ученика';
    by('error').textContent='Загрузка…';
    form.hidden=true;by('archive').hidden=true;dialog.showModal();
    try{
      const response=await fetch('./api/roster'+(student?'?student='+encodeURIComponent(student):''));
      if(!response.ok)throw Error();
      const data=await response.json();
      if(sequence!==requestId)return;
      programs=data.programs;
      current=data.current;
      oldItems=new Map(current?.groups.flatMap(g=>g.items.map(i=>[i.id,i.title]))||[]);
      by('error').textContent='';
      if(archive){
        const list=by('archive');
        list.hidden=false;list.replaceChildren();
        if(!data.archive.length)list.textContent='Архив пуст.';
        for(const {id,name} of data.archive){
          const row=make('div','');row.className='roster-line';
          row.append(make('span',name+' · '+id),button('Восстановить',()=>save({action:'restore',id})));
          list.append(row);
        }
        return;
      }
      form.reset();auto='';
      if(current){
        current.key='current';
        current.groups=current.groups.filter(g=>!g.history);
      }
      fields.studentName.value=current?.name||tile?.dataset.name||'';
      fields.studentName.readOnly=!!tile;
      fields.code.value=current?.id||'';
      fields.code.readOnly=!!current;
      fields.grade.value=String(current?.grade||parseInt(tile?.dataset.grade||tile?.dataset.level)||({ОГЭ:9,ЕГЭ:11}[tile?.dataset.level])||5);
      fields.subject.disabled=!!current;
      for(const option of fields.subject.options)option.disabled=!!owner&&tile.dataset.topics.split(' ').includes(option.value);
      fields.subject.value=current?.subject||[...fields.subject.options].find(o=>!o.disabled).value;
      by('discard').hidden=!current?.pending;
      by('note').textContent=current?'Изменения попадут на сайт с новым уроком. Прежние занятия и оценки сохранятся. Исключённые навыки опубликованной карты останутся в разделе истории.':
        'Кабинет сохранится на этом компьютере. Имя, программа и свои навыки попадут на сайт при публикации первого занятия.';
      submit.textContent=current?'Сохранить программу':owner?'Добавить предмет':'Создать кабинет';
      form.hidden=false;options();dialog.scrollTop=0;
      (current?fields.program:owner?fields.subject:fields.studentName).focus();
    }catch{by('error').textContent='Не удалось загрузить список. Перезапустите сервис.';}
  }
  by('close').onclick=()=>dialog.close();
  const add=button('+ Добавить ученика',()=>open()),archive=button('Архив учеников',()=>open(true));
  add.className='ls-open';archive.className='reset';
  document.querySelector('.section-head').append(add,archive);
  for(const tile of document.querySelectorAll('[data-card]')){
    const actions=tile.querySelectorAll('[data-cabinet]');
    for(const row of actions){
      const edit=button('Программа · '+row.dataset.subject,()=>open(false,tile,row.dataset.cabinet));
      edit.className='roster-edit';row.append(edit);
    }
    if(tile.dataset.topics.split(' ').length<3){
      const another=button('+ Добавить предмет',()=>open(false,tile));
      another.className='roster-edit';tile.append(another);
    }
    const remove=button('Убрать из списка',()=>{
      if(confirm('Переместить в локальный архив ученика «'+tile.dataset.name+'» со всеми его кабинетами? Материалы и доступ по опубликованным ссылкам сохранятся.'))
        save({action:'archive',id:tile.dataset.slug});
    });
    remove.className='roster-remove';tile.append(remove);
  }
})();

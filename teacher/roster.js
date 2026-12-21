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
  const boxes=()=>[...groups.querySelectorAll('input')];
  function count(){
    const total=boxes().reduce((n,b)=>n+(b.checked?Number(b.dataset.size):0),0);
    by('count').textContent='Навыков на карте · '+total;
    by('all').textContent=total?'Снять все разделы':'Выбрать все разделы';
    form.querySelector('[type=submit]').disabled=!total;
  }
  by('all').onclick=()=>{
    const check=!boxes().some(b=>b.checked);
    boxes().forEach(b=>b.checked=check);count();
  };
  const normalize=s=>s.toLowerCase().replaceAll('ё','е').trim();
  function filter(){
    const query=normalize(by('search').value);
    let matches=0;
    for(const row of groups.children){
      const detail=row.querySelector('details');
      const whole=normalize(detail.querySelector('summary').textContent).includes(query);
      let found=false;
      for(const li of detail.querySelectorAll('li')){
        li.hidden=!whole&&!normalize(li.textContent).includes(query);
        if(!li.hidden)found=true;
      }
      row.hidden=!found;
      detail.open=!!query&&found;
      if(found)matches++;
    }
    by('matches').textContent=query?'Разделов найдено — '+matches+'. Галочка включает раздел целиком.':'';
  }
  by('search').oninput=filter;
  by('search').onkeydown=event=>{if(event.key==='Enter')event.preventDefault();};
  function render(){
    by('search').value='';
    by('matches').textContent='';
    groups.replaceChildren();
    const p=programs.find(p=>p.key===fields.program.value);
    for(const g of p.groups){
      const row=make('div',''),box=document.createElement('input'),detail=make('details','');
      box.type='checkbox';box.checked=!g.optional;box.value=g.id;box.dataset.size=g.items.length;
      box.setAttribute('aria-label',g.name);box.onchange=count;
      const list=make('ul','');
      for(const item of g.items)list.append(make('li',item.title));
      detail.append(make('summary',g.name+' · '+g.items.length+(g.optional?' · по выбору':'')),list);
      row.append(box,detail);groups.append(row);
    }
    count();
  }
  function options(){
    fields.program.replaceChildren();
    for(const p of programs)if(p.subject===fields.subject.value&&(!p.grade||p.grade===Number(fields.grade.value)))
      fields.program.add(new Option(p.label,p.key));
    render();
  }
  fields.grade.onchange=fields.subject.onchange=options;
  fields.program.onchange=render;
  form.onsubmit=e=>{
    e.preventDefault();
    save({action:'add',name:fields.studentName.value.trim(),id:fields.code.value,key:fields.program.value,
      grade:Number(fields.grade.value),sections:boxes().filter(b=>b.checked).map(b=>b.value)});
  };
  async function open(archive){
    by('title').textContent=archive?'Архив учеников':'Добавить ученика';
    by('error').textContent='Загрузка…';
    form.hidden=true;by('archive').hidden=true;dialog.showModal();
    try{
      const response=await fetch('./api/roster');
      if(!response.ok)throw Error();
      const data=await response.json();
      programs=data.programs;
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
      }else{form.hidden=false;options();fields.studentName.focus();}
    }catch{by('error').textContent='Не удалось загрузить список. Перезапустите сервис.';}
  }
  by('close').onclick=()=>dialog.close();
  const add=button('+ Добавить ученика',()=>open(false)),archive=button('Архив учеников',()=>open(true));
  add.className='ls-open';archive.className='reset';
  document.querySelector('.section-head').append(add,archive);
  for(const tile of document.querySelectorAll('[data-card]')){
    const remove=button('Убрать из списка',()=>{
      if(confirm('Переместить в локальный архив ученика «'+tile.dataset.name+'» со всеми его кабинетами? Материалы и доступ по опубликованным ссылкам сохранятся.'))
        save({action:'archive',id:tile.dataset.slug});
    });
    remove.className='roster-remove';tile.append(remove);
  }
})();

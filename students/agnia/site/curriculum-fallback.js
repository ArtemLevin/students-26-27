// Read the same canonical catalog for a textual fallback; never write mastery.
const host=document.getElementById('curriculumFallback');
try {
 const response=await fetch('./data/competency-catalog.json');
 if(!response.ok)throw Error('HTTP '+response.status);
 const catalog=await response.json();
 const list=document.createElement('ul');
 for(const g of catalog.groups){const li=document.createElement('li'),d=document.createElement('details'),s=document.createElement('summary'),ul=document.createElement('ul');s.textContent=g.name;for(const i of g.items){const skill=document.createElement('li');skill.textContent=i.title;ul.append(skill);}d.append(s,ul);li.append(d);list.append(li);}
 host.replaceChildren(list);
} catch(error){host.textContent='Каталог временно недоступен.';console.error(error);}

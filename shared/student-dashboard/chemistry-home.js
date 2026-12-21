// The historical chemistry section has cards but no independent mastery data.
import {mountHome} from './atlas-home.js';
const rows=Array.from(document.querySelectorAll('article.card'),card=>{
  const [day,month,year]=card.querySelector('.eyebrow').textContent.trim().slice(-8).split('.');
  const materials={};
  for(const a of card.querySelectorAll('a[href]'))materials[a.pathname.split('.').pop()]=a.getAttribute('href');
  return {date:'20'+year+'-'+month+'-'+day,title:card.querySelector('h2').textContent,href:materials.html,materials};
});
if(rows.length)await mountHome({rows,root:new URL('../',document.baseURI),
  contract:{studentName:'Ксения Клыкова',program:'Химия · 10 класс',studentId:'chemistry'}});

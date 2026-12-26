import {reciprocalPlots} from '../ui/enumerated.mjs';

export function plots(picture){
  const grid=document.createElement('div');
  grid.className='task-plots';
  for(const [index,k] of reciprocalPlots(picture).entries()){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const add=(name,attrs,text)=>{
      const node=document.createElementNS(svg.namespaceURI,name);
      for(const [key,val] of Object.entries(attrs))node.setAttribute(key,val);
      if(text!=null)node.textContent=text;
      svg.append(node);
    };
    svg.setAttribute('viewBox','-122 -142 244 264');
    svg.setAttribute('role','img');
    svg.setAttribute('aria-label','График '+(index+1));
    add('text',{x:0,y:-119,'text-anchor':'middle','font-weight':700},index+1);
    for(let i=-3;i<=3;i++){
      const n=i*36;
      add('path',{d:'M'+n+' -108v216 M-108 '+n+'h216',stroke:i?'#d9e6e1':'#254a44','stroke-width':i?1:1.6});
      if(i&&Math.abs(i)<3){
        add('text',{x:n,y:k*i>0?16:-7,'text-anchor':'middle'},i);
        add('text',{x:k*i>0?-7:7,y:-n+5,'text-anchor':k*i>0?'end':'start'},i);
      }
    }
    add('path',{d:'M-4 -102L0 -110L4 -102 M102 -4L110 0L102 4',fill:'#254a44'});
    add('text',{x:98,y:-9},'x');
    add('text',{x:8,y:-96},'y');
    for(const sign of [-1,1]){
      const points=[];
      for(let i=0;i<=200;i++){
        const edge=Math.abs(k)/3,x=sign*(edge+(3-edge)*i/200);
        points.push((36*x).toFixed(3)+','+(-36*k/x).toFixed(3));
      }
      add('polyline',{points:points.join(' '),fill:'none',stroke:'#086c5b','stroke-width':2.8});
    }
    grid.append(svg);
  }
  return grid;
}

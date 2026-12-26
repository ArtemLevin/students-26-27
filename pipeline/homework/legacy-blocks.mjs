// Alternate historical layouts. Keep local numbering for evidence lookup.
// Text is used only in memory to produce fingerprints and matching windows.
export function legacyBlocks(text){
  const start=/тренировочный\s+блок|(?:самостоятельная|ежедневная|путь а[.])\s+тренировка/iu.exec(text);
  if(!start)return [];
  const block=text.slice(start.index).split(/^\s*\\(?:section|headsec|sect|topic|maintitle)[^\n]{0,40}ответы/imu)[0];
  const titles=[...block.matchAll(/\\(?:subsection\*?|textbf)\{(?:задача|задание)\s+(\d+)[.}]/giu)];
  if(titles.length){
    if(titles.some((m,i)=>+m[1]!==i+1))return [];
    return titles.map((m,i)=>({number:i+1,text:block.slice(m.index,titles[i+1]?.index).trim()}));
  }
  const macros=[...block.matchAll(/^\s*\\(?:qtask|task)\{(?!\d+\})/gm)];
  if(macros.length){
    if(/\\item\b/.test(block))return [];
    return macros.map((m,i)=>({number:i+1,text:block.slice(m.index,macros[i+1]?.index).trim()}));
  }
  // Skip subparts when counting, keeping their full text under the parent.
  const items=[];
  let depth=0,at=null,day=null,stream=null,number=0;
  const keys=new Set();
  function finish(end){
    if(at===null)return true;
    const value=block.slice(at,end).trim(),key=[day,stream,number].join('/');
    if(!value||value.startsWith('[')||keys.has(key))return false;
    keys.add(key);
    items.push({day,stream,number,text:value});
    at=null;
    return true;
  }
  for(const m of block.matchAll(/\\sub(?:section|topic|sect)\*?\{(\d\d\.\d\d)(?:\.\d{4})?\s*(?:·\s*(формулы|упражнения)[^}]*)?\}|\\(begin|end)\{enumerate\}(?:\[([^\]]*)\])?|\\item\b/giu)){
    if(m[1]){
      if(depth)return [];
      day=m[1];stream=m[2]?.toLowerCase()??null;
    }else if(m[3]==='begin'){
      if(depth++===0){
        const opts=m[4]??'';
        if(/\\(?:alph|Alph|roman)\*/.test(opts))return [];
        const first=opts.match(/\bstart\s*=\s*(\d+)/)?.[1];
        if(first&&Number(first)!==number+1)return [];
        if(!first&&!/\bresume\b/.test(opts))number=0;
      }
    }else if(m[3]==='end'){
      if(--depth<0||(!depth&&!finish(m.index)))return [];
    }else if(depth===1){
      if(!finish(m.index))return [];
      at=m.index+m[0].length;number++;
    }
  }
  return depth?[]:items;
}

export function check(value,reason){if(!value)throw Error(reason);}
export const envelope='haos-material-1';
export const normalized=s=>s.replace(/\s+/gu,' ').trim();
export const subjects={математика:'math',физика:'physics',химия:'chemistry'};

export function describe(path){
  const m=/^students\/([a-z0-9_]+)\/((?:chemistry\/)?)(tex_do[cс]s|pdf_docs|review_docs)\/(?:[\w-]+\/)*([^/]+)\.(tex|pdf)$/iu.exec(path);
  if(!m)return;
  const [,student,prefix,dir,stem,ext]=m;
  const key=[student,prefix,dir==='review_docs'?'review':'checklist',path.split('/').slice(prefix?4:3).join('/').slice(0,-4)].join('/');
  return {student,key,path,stem,kind:dir==='review_docs'?'review':'checklist',ext:ext.toLowerCase(),chemistry:!!prefix};
}

export function marker(meta){
  return '% HAOS-BEGIN\n'+JSON.stringify(meta,null,2).split('\n').map(l=>'% '+l).join('\n')+'\n% HAOS-END\n';
}
export function parseMarker(text){
  const lines=text.split(/\r?\n/);
  const hits=lines.flatMap((l,i)=>/HAOS-(?:BEGIN|END)/.test(l)?[i]:[]);
  if(!hits.length)return null;
  const [a,b]=hits;
  check(hits.length===2 && /^\s*%\s*HAOS-BEGIN\s*$/.test(lines[a]) &&
    /^\s*%\s*HAOS-END\s*$/.test(lines[b]) && lines.slice(a+1,b).every(l=>/^\s*%/.test(l)),'marker');
  const data=JSON.parse(lines.slice(a+1,b).map(l=>l.replace(/^\s*% ?/,'')).join('\n'));
  check(data && (data.format===envelope||data.format==='haos-material-3'&&data.type==='external'||data.format==='haos-material-2'&&data.type==='review'),'format');
  if(data.format==='haos-material-2'||data.format==='haos-material-3'){
    check(lines.slice(0,a).join('\n').trimEnd().endsWith('\\end{document}')&&
      !lines.slice(b+1).join('').trim(),'marker-position');
  }
  // Normalize only the public checklist field on the freshly parsed copy.
  // Both the teacher preview and HAOS import compare it with canonical tasks.
  if(data.type==='checklist' && Array.isArray(data.input?.blocks)){
    for(const block of data.input.blocks){
      if(!Array.isArray(block?.tasks))continue;
      for(const task of block.tasks){
        if(task?.obligation==='unknown')task.obligation=null;
      }
    }
  }
  return data;
}

export function sourceDate(stem){
  const local=/(?:^|[^0-9])(\d\d)\.(\d\d)\.(20\d\d|\d\d)(?!\d)/.exec(stem);
  const iso=/(?:^|[^0-9])(20\d\d-\d\d-\d\d)(?!\d)/.exec(stem);
  const date=local?'20'+local[3].slice(-2)+'-'+local[2]+'-'+local[1]:iso?.[1];
  if(date&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date)return date;
}

// Public deadlines must be explicit ISO instants. Never infer one from a file name.
export function deadline(value){
  if(value===undefined)return null;
  const m=typeof value==='string'&&/^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  check(m&&Number.isFinite(Date.parse(value))&&new Date(m[1]).toISOString().startsWith(m[1]),'dueAt');
  return value;
}

export function requireEvidence(sheet){
  check(Array.isArray(sheet?.rows)&&sheet.rows.some(r=>r.status!=='UNKNOWN'),'empty-review');
}

// The checklist author selects evidence. Reuse the teacher's parser and catalog
// so an invalid suggestion cannot silently enter the publication form.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validatePublic} from '../services/teacher/publication.mjs';
import {context} from '../services/teacher/lesson-stage.mjs';
import {previewLesson} from '../services/teacher/lesson-input.mjs';

export function checkChecklist(bytes,ctx,date){
  const draft=previewLesson(bytes,ctx);
  if(draft.source!=='tex'||draft.lessonDate!==date)throw Error('Проверьте блок занятия и дату');
  return draft;
}

export function attachChecklist(bytes,data,ctx,date){
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  if(!/^[ \t]*\\end\{document\}[ \t]*(?:%.*)?$/m.test(text))throw Error('Нет конца документа');
  const nl=text.includes('\r\n')?'\r\n':'\n';
  const lines=JSON.stringify(data,null,2).split('\n').map(s=>'% '+s);
  const suffix=[...(text.endsWith('\n')?[]:['']),'% LESSON_METADATA_BEGIN',...lines,'% LESSON_METADATA_END',''].join(nl);
  const output=Buffer.concat([bytes,Buffer.from(suffix)]);
  // Detect existing blocks, mismatched HAOS, unknown IDs and malformed fields
  // before creating the destination. Original TeX and HAOS remain byte-identical.
  checkChecklist(output,ctx,date);
  return output;
}

const read=file=>readFileSync(file);
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const [mode,id,date,src,json,dst,...extra]=process.argv.slice(2);
    const ctx=context(fileURLToPath(new URL('../',import.meta.url)),id);
    if(mode==='catalog'&&!date){
      console.log(JSON.stringify({studentId:id,subject:ctx.subject,groups:ctx.catalog.data.groups.map(g=>({
        name:g.name,items:g.items.map(({id,title})=>({id,title}))
      }))}));
    }else if(mode==='attach'&&dst&&!extra.length){
      const data=JSON.parse(read(json).toString('utf8').replace(/^\uFEFF/,''));
      const out=attachChecklist(read(src),data,ctx,date);
      await validatePublic(out,date,id);
      writeFileSync(dst,out,{flag:'wx',mode:0o600});
      console.log('verified',data.skills.length);
    }else if(mode==='check'&&src&&!json){
      const bytes=read(src);
      const draft=checkChecklist(bytes,ctx,date);
      await validatePublic(bytes,date,id);
      console.log(JSON.stringify({studentId:id,date,hasHaos:draft.hasHaos,skills:draft.skills.length}));
    }else throw Error('catalog STUDENT | attach STUDENT YYYY-MM-DD draft.tex lesson.json final.tex | check STUDENT YYYY-MM-DD final.tex');
  }catch(e){
    console.error(e.code==='EEXIST'?'Файл назначения уже существует':e instanceof SyntaxError?'Проверьте JSON занятия':e.message);
    process.exitCode=1;
  }
}

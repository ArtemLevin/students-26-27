import fs from 'node:fs';
import path from 'node:path';
import {normalizeLessonDate} from './artifact.mjs';

const escapeText=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

// Deliberately static: only the PDF and the archive are navigable.
export function renderPage(date,title,archive){
  if(typeof title!=='string'||!title.trim()||/[\x00-\x1f]/.test(title))throw Error('Invalid PDF title');
  const {base,iso}=normalizeLessonDate(date);
  const pdf='../pdf_docs/'+base+'.pdf',text=escapeText(title.trim());
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${text} · ${base}</title>
<style>
*{box-sizing:border-box}
body{margin:0;color:#192f34;background:#f6f7f5;font:16px/1.45 system-ui,sans-serif}
main{max-width:1180px;margin:auto;padding:clamp(12px,3vw,32px);height:100vh;height:100dvh;display:flex;flex-direction:column;gap:12px}
header,nav{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap}
a{color:#00605a;text-underline-offset:.2em}
time{font-variant-numeric:tabular-nums;color:#546267}
h1{font-size:clamp(1.25rem,3vw,2rem);line-height:1.2;margin:0;overflow-wrap:anywhere}
iframe{width:100%;flex:1;min-height:55vh;border:1px solid #d6dddb;border-radius:8px;background:white}
</style>
</head>
<body>
<main>
<nav><a href="${archive?'archive.html':'index.html'}">← К занятиям</a><a href="${pdf}">Открыть PDF</a></nav>
<header><h1>${text}</h1><time datetime="${iso}">${base}</time></header>
<iframe id="lesson-pdf" title="Пособие за ${base}" src="${pdf}"></iframe>
</main>
</body>
</html>
`;
}

// Only replace an exact output of our template. Never overwrite hand-authored lessons.
export function planPdfPage(site,date,title){
  const {base}=normalizeLessonDate(date),page=path.join(site,base+'.html');
  const pdf=path.join(site,'..','pdf_docs',base+'.pdf');
  if(!fs.lstatSync(pdf,{throwIfNoEntry:false})?.isFile())throw Error('Missing PDF: '+base+'.pdf');
  const bytes=fs.readFileSync(pdf);
  if(bytes.subarray(0,5).toString()!=='%PDF-'||!bytes.subarray(-1024).includes('%%EOF'))throw Error('Invalid PDF envelope');
  const entry=fs.lstatSync(page,{throwIfNoEntry:false});
  if(entry&&!entry.isFile())throw Error('Unsafe lesson path');
  const before=entry?fs.readFileSync(page,'utf8'):null;
  if(before!==null){
    const old=before.match(/<h1>([^<]+)<\/h1>/)?.[1]?.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
    if(!old||before!==renderPage(date,old,before.includes('href="archive.html"')))throw Error('Existing custom HTML protected: '+base);
  }
  return {before,title:title.trim(),html:renderPage(date,title,fs.existsSync(path.join(site,'archive.html'))),bytes};
}

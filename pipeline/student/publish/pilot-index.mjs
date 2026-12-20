import {createHash} from 'node:crypto';


// Keep the pilot's static fallback and inline module in sync with the same registry.
export function projectPilotIndex(html, source) {
  // The CI classifier also calls this on proposed changes. Read data only.
  const rows = JSON.parse(/export const LESSONS\s*=\s*(\[[\s\S]*?\]);/.exec(source)?.[1] ?? 'null');
  if (!Array.isArray(rows)) throw Error('Expected generated pilot registry');
  const latest = rows[0];
  if (!latest || rows.some(row => row.date > latest.date)) throw Error('Invalid latest lesson');
  const [year,month,day] = latest.date.split('-');
  const date = [day,month,year.slice(-2)].join('.');
  if (!/^\d{2}\.\d{2}\.\d{2}$/.test(date) || latest.href !== date+'.html') {
    throw Error('Unexpected pilot lesson URL');
  }
  const hash = createHash('sha256').update(source).digest('hex').slice(0,16);
  const title = latest.title.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const moduleLink = /(from\s+["']\.\/lesson-registry\.js\?v=)(?:\d{8}|[a-f0-9]{16})(["'])/g;
  const card = /(<aside class="la-hero-note"><span class="la-index">ТЕКУЩАЯ ТЕМА<\/span>)<strong>[^<]*<\/strong><p>[^<]*<\/p><a id="latest-lesson-link" href="\d\d\.\d\d\.\d\d\.html">/g;
  if (html.match(moduleLink)?.length !== 1 || html.match(card)?.length !== 1) {
    throw Error('Unexpected pilot index template');
  }
  return html.replace(moduleLink, (_,prefix,quote) => prefix+hash+quote)
    .replace(card, (_,prefix) => prefix+'<strong>'+title+'</strong><p>'+date+
      '</p><a id="latest-lesson-link" href="'+latest.href+'">');
}

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { checkPack } from './intake.mjs';

const normalize = text => text.normalize('NFC').replace(/\s+/gu,' ').trim();

// The renderer and the verifier share a public numbering convention. No
// private IDs, instructions to the model or invisible PDF markers are needed.
export function printRows(plan, snapshots) {
  checkPack(plan,snapshots);
  const days = new Map(snapshots.map(({manifest:m})=>[m.practiceDate,m]));
  const rows = [];
  for (const {practiceDate} of plan.days) {
    const m = days.get(practiceDate);
    if (practiceDate) rows.push({text:practiceDate.split('-').reverse().join('.')});
    for (const stream of plan.mode === 'C' ? ['formula','exercise'] : ['exercise']) {
      if (plan.mode === 'C') rows.push({text:stream === 'formula' ? 'Формулы' : 'Упражнения'});
      const leaves = m.leaves.filter(l=>l.stream === stream)
        .sort((a,b)=>a.number-b.number || a.part-b.part);
      for (const leaf of leaves) {
        const label = leaf.number + (leaf.part ? '.' + leaf.part : '') + ')';
        rows.push({itemId:leaf.itemId,text:label+' '+normalize(leaf.statement)});
      }
    }
  }
  return rows;
}

// Only plain, extractable text can pass automatically. Preserve signs, powers,
// punctuation and ordering. Never log the PDF body or the converter's stderr.
export function verifyPdf(plan, snapshots, pdf, {hasFigures=false}={}) {
  const rows = printRows(plan,snapshots);
  if (!Buffer.isBuffer(pdf) || pdf.length > 32*1024*1024 ||
    pdf.subarray(0,5).toString() !== '%PDF-') throw Error('Invalid checklist PDF');
  const sha256 = createHash('sha256').update(pdf).digest('hex');
  const review = (reason,index) => ({status:'review_required',sha256,reason,...(index!==undefined && {index})});
  const result = spawnSync('pdftotext',['-enc','UTF-8','-nopgbrk','-','-'],{
    input:pdf,encoding:'utf8',timeout:15000,maxBuffer:4*1024*1024,windowsHide:true
  });
  if (result.error || result.status !== 0 || result.stderr.trim() || result.stdout.includes('�'))
    return review('extraction');
  if (hasFigures || rows.some(r=>/[\\$^_{}]|[∫√∑]/u.test(r.text))) return review('visual_math');
  const lines=result.stdout.split(/\r?\n/).map(normalize);
  const start=lines.indexOf('Тренировочный блок');
  const end=lines.indexOf('Ответы',start+1);
  if (start<0 || end<0 || lines.lastIndexOf('Тренировочный блок')!==start ||
      lines.lastIndexOf('Ответы')!==end) return review('boundaries');
  const body=normalize(lines.slice(start+1,end).join(' '));
  let offset=0;
  for (const [i,row] of rows.entries()) {
    if (!body.startsWith(row.text,offset)) return review('row',i+1);
    offset+=row.text.length;
    if (offset<body.length && body[offset++]!==' ') return review('row',i+1);
  }
  if (offset!==body.length) return review('extra_content');
  return {status:'text_verified',sha256,units:rows.filter(r=>r.itemId).length};
}

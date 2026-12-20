// Build a one-page PDF with a real xref so pdfinfo can validate it without a TeX installation.
export function page() {
  let s = '%PDF-1.4\n';
  const offsets = [];
  for (const body of ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << >> >>']) {
    offsets.push(s.length);
    s += offsets.length+' 0 obj\n'+body+'\nendobj\n';
  }
  const pos = s.length;
  s += 'xref\n0 4\n0000000000 65535 f \n';
  for (const offset of offsets) s += String(offset).padStart(10,'0')+' 00000 n \n';
  return Buffer.from(s+'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n'+pos+'\n%%EOF\n');
}


import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

// Produce real two-page PDFs independently of the verification code.
export function render(lines) {
  const script = `
import sys, json
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase import pdfmetrics
pdfmetrics.registerFont(TTFont("Test",sys.argv[1]))
c=Canvas(sys.stdout.buffer)
for i,line in enumerate(json.load(sys.stdin)):
    if i==5: c.showPage()
    c.setFont("Test",12)
    c.drawString(40,760-22*(i%5),line)
c.save()
`;
  const result=spawnSync(process.env.HAOS_PYTHON || 'python', ['-c',script,
    process.env.HAOS_FONT || '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'],
    {input:JSON.stringify(lines)});
  assert.equal(result.status,0,result.stderr?.toString());
  return result.stdout;
}

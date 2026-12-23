import { esc } from './doc-letterhead'

const ROWS = [
  ['1', 'Container 40 HC', '2', '3,200.00'],
  ['2', 'Customs clearance', '1', '450.00'],
  ['3', 'Inland transport', '1', '380.00'],
]

/** The body of the sample document in the preview. `tr` gives the sample text with that number in the page language. */
export const sampleHtml = (
  tr: (i: number) => string,
  today: string,
) => `<table style="width:100%;margin-bottom:5mm;border:0"><tr>
<td style="border:0;padding:0;vertical-align:top"><b>${esc(tr(1))}:</b> Customer Co.<br>Port Said, Egypt</td>
<td style="border:0;padding:0;text-align:end;vertical-align:top"><b>${esc(tr(2))}:</b> ${today}<br><b>${esc(tr(3))}:</b> DOC-0001</td></tr></table>
<table><thead><tr><th>${esc(tr(4))}</th><th>${esc(tr(5))}</th><th>${esc(tr(6))}</th><th>${esc(tr(7))}</th></tr></thead><tbody>
${ROWS.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}
<tr><td colspan="3" style="text-align:end"><b>${esc(tr(8))}</b></td><td><b>4,030.00</b></td></tr></tbody></table>
<p style="margin-top:6mm;color:#555;font-size:9pt">${esc(tr(9))}</p>`

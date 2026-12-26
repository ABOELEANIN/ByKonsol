// The evidence of a run as an Excel file: a summary, one readable block for each test, and a flat list for filters.
import { loadExcel, type Worksheet } from '@/shared/lib/excel'
import { blockOf } from './block'
import { flatRows, type Defect, type FullRun, type Result } from './evidence'

type Say = (text: string) => string
const COLOR = { 'VERIFIED PASS': 'ff15803d', 'VERIFIED FAIL': 'ffb91c1c', BLOCKED: 'ffc2410c' }

function summary(sheet: Worksheet, run: FullRun, results: Result[], say: Say) {
  sheet.columns = [{ width: 16 }, { width: 14 }, { width: 14 }, { width: 60 }, { width: 18 }]
  sheet.addRow([say('COMPLIANCE TESTS')]).font = { bold: true, size: 14 }
  const facts: [string, string | number][] = [
    ['RUN', run.run_no],
    ['ASKED BY', run.asked_name],
    ['WHEN', run.asked_at],
    ['PASSED', run.passed],
    ['FAILED', run.failed],
    ['NOT CARRIED OUT', run.blocked],
    ['REVIEW', run.review ? `${say(run.review)} · ${run.reviewed_name}` : say('Not reviewed yet')],
    ...Object.entries(run.versions),
  ]
  for (const [name, value] of facts) sheet.addRow([say(name), value])
  sheet.addRow([])
  sheet.addRow(['TEST', 'MODULE', 'RULE', 'NAME', 'OUTCOME'].map(say)).font = { bold: true }
  for (const r of results) {
    const row = sheet.addRow([r.test_id, r.test.module, r.test.rule_id, say(r.test.title), say(r.status)])
    row.getCell(5).font = { bold: true, color: { argb: COLOR[r.status] } }
  }
}
function blocks(sheet: Worksheet, run: FullRun, results: Result[], defects: Defect[], say: Say) {
  sheet.columns = [{ width: 18 }, { width: 120 }]
  for (const r of results) {
    const head = sheet.addRow([r.test_id, `${say(r.test.title)} · ${say(r.status)}`])
    head.font = { bold: true, color: { argb: COLOR[r.status] } }
    for (const { head: name, lines } of blockOf(run, r, defects)) {
      const row = sheet.addRow([say(name), lines.map(say).join('\n')])
      row.alignment = { wrapText: true, vertical: 'top' }
      row.getCell(1).font = { bold: true }
    }
    sheet.addRow([])
  }
}
function flat(sheet: Worksheet, run: FullRun, results: Result[]) {
  const rows = flatRows(run, results)
  const heads = Object.keys(rows[0] ?? {})
  sheet.columns = heads.map(h => ({ header: h, width: 18 }))
  sheet.getRow(1).font = { bold: true }
  for (const row of rows) sheet.addRow(Object.values(row))
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: Math.max(heads.length, 1) } }
}

export async function evidenceFile(
  run: FullRun,
  results: Result[],
  defects: Defect[],
  { say, rtl }: { say: Say; rtl: boolean },
) {
  const Excel = await loadExcel()
  const book = new Excel.Workbook()
  const add = (name: string, ySplit = 0) =>
    book.addWorksheet(say(name).slice(0, 31), { views: [{ state: 'frozen', ySplit, rightToLeft: rtl }] })
  summary(add('SUMMARY'), run, results, say)
  blocks(add('EVIDENCE'), run, results, defects, say)
  flat(add('FLAT LIST', 1), run, results)
  return new Blob([await book.xlsx.writeBuffer()], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

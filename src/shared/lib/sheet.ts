// Reads the rows and dates of a spreadsheet file (.xlsx or .csv) in the browser.
import { readCsv } from './csv'
import { cellText, loadExcel } from './excel'

// ---------- files ----------
/** RFC 4180 CSV parser (quotes, commas and line breaks inside quotes). Detects ; and tab separators. */
export function parseCsv(text: string, keepEmpty = false): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  const first = text.slice(0, text.indexOf('\n') > 0 ? text.indexOf('\n') : text.length)
  const sep = [',', ';', '\t'].map(s => [s, first.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  return readCsv(text, sep)
    .map(row => row.map(c => c.trim()))
    .filter(row => keepEmpty || row.some(c => c !== ''))
}

/** The rows of the largest sheet, as text */
export async function sheetRows(f: File, keepEmpty = false): Promise<string[][]> {
  const ExcelJS = await loadExcel()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await f.arrayBuffer())
  const ws = wb.worksheets.reduce((a, b) => (b.rowCount * b.columnCount > a.rowCount * a.columnCount ? b : a))
  const rows: string[][] = []
  ws.eachRow({ includeEmpty: keepEmpty }, row => {
    const out: string[] = []
    row.eachCell({ includeEmpty: true }, (c, i) => {
      out[i - 1] = cellText(c.value)
    })
    rows.push(Array.from(out, x => (x ?? '').trim()))
  })
  return rows
}

/** A date as Excel counts it: days since 1900, five digits before the point */
const fromSerial = (t: string) =>
  /^\d{5}(\.|$)/.test(t) && Number.isFinite(+t)
    ? new Date(Math.round((+t - 25569) * 86400000)).toISOString().slice(0, 10)
    : ''

// ---------- values ----------
const MON: Record<string, number> = {
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12,
}
const pad = (n: number) => String(n).padStart(2, '0')
/** A date in any usual way of writing (day first) as 2026-12-31; empty when it is none. */
export function toIsoDate(v: string): string {
  const t = (v || '').trim()
  if (!t) return ''
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`
  m = t.match(/^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*[-/ ](\d{2,4})/)
  if (m && MON[m[2].toUpperCase()]) {
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]
    return `${y}-${pad(MON[m[2].toUpperCase()])}-${pad(+m[1])}`
  }
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/) // day first (Egypt, Europe)
  if (m) {
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]
    return `${y}-${pad(+m[2])}-${pad(+m[1])}`
  }
  return fromSerial(t)
}

/** The rows of a chosen file, whatever of the two kinds it is. Empty rows stay, so that a row keeps its number. */
export async function fileRows(f: File): Promise<string[][]> {
  if (/\.(csv|tsv|txt)$/i.test(f.name)) return parseCsv(await f.text(), true)
  return sheetRows(f, true)
}

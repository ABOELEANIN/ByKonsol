// ExcelJS in the browser: the browser build is loaded on first use, typed with the package's own types.
import type * as ExcelJS from 'exceljs'

type ExcelNS = typeof ExcelJS
type Worksheet = ExcelJS.Worksheet
export type { Workbook, Worksheet } from 'exceljs'

/** Loads the browser build of ExcelJS (it avoids Node-only modules). */
export async function loadExcel(): Promise<ExcelNS> {
  const mod = (await import('exceljs/dist/exceljs.min.js')) as ExcelNS & { default?: ExcelNS }
  return mod.default || mod
}

/** Plain text of a rich-text cell value. */
const richText = (v: unknown): string =>
  Array.isArray(v) ? v.map(t => String((t as { text?: unknown }).text ?? '')).join('') : ''

/** What a person reads in a cell: the result of a formula, a date as 2026-12-31, nothing for an error. */
export const cellText = (v: unknown): string => {
  if (v == null) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v !== 'object') return String(v)
  if ('result' in v) return cellText(v.result)
  if ('text' in v) return cellText(v.text)
  return 'richText' in v ? richText(v.richText) : ''
}

type Say = (text: string) => string
type Head = { label: string; width: number; note?: string }
/**
 * The first line of a form: titles in white on a colour, and it stays in sight.
 * The titles stay in English, because the import reads them; the notes on them are for the person.
 */
export function styleHead(ws: Worksheet, cols: Head[], color: string, say: Say) {
  ws.columns = cols.map(c => ({ header: c.label, width: c.width }))
  const row = ws.getRow(1)
  row.height = 30
  row.eachCell((cell, i) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } }
    cell.alignment = { vertical: 'middle', wrapText: true }
    const note = cols[i - 1]?.note
    if (note) cell.note = say(note)
  })
  ws.views = [{ state: 'frozen', ySplit: 1 }]
}

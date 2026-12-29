// Forms to fill in with Excel and upload again: making the form, and reading the rows of the filled one.
import { loadExcel, styleHead } from './excel'
import { toIsoDate } from './sheet'

/** The text of a number without thousands separators; null when it is none. */
const numberText = (v: string) => {
  const t = v.replace(/[,\s]/g, '')
  return t !== '' && Number.isFinite(Number(t)) ? t : null
}
const YES = ['y', 'yes', 'true', '1', 'x']
const NO = ['n', 'no', 'false', '0']

/** The note on a column whose values come from a list of the app; public.fn_lookup_fit checks them when the rows are saved */
export const LOOKUP_NOTE = 'Write a code from the list of this column'

export type SheetCol = {
  key: string
  label: string
  required?: boolean
  width?: number
  note?: string
  type?: 'text' | 'number' | 'date' | 'yesno'
  /** The only values it takes: the code is what counts, the name is understood too */
  choices?: { code: string; name?: string }[]
  /** Several of the choices, with commas between them */
  many?: boolean
}
/** A value that does not fit its column, or an empty one that is needed */
export type Misfit = { label: string; value: string }
/** One filled line of a form: its number in the file, its values by column, and what is wrong with it */
export type SheetRow = { row: number; values: Record<string, string>; wrong: Misfit[] }
/** One record made of the rows, ready to be sent, or what is wrong with it */
export type SheetRecord = { row: number; code: string; data: Record<string, unknown>; wrong: Misfit[] }

const title = (v: string) => v.replace(/[*_]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
const heading = (c: SheetCol) => (c.required ? `${c.label} *` : c.label)
const noteOf = (c: SheetCol) =>
  [
    c.note,
    c.type === 'yesno' && 'Y or N',
    c.type === 'date' && 'For example 2026-12-31',
    c.choices && c.choices.length <= 60 && c.choices.map(x => (x.name ? `${x.code} = ${x.name}` : x.code)).join('\n'),
  ]
    .filter(Boolean)
    .join('\n')

/** The empty form: one sheet, the titles on the first line, lists to pick from where a column has a few choices. */
export async function buildForm(name: string, cols: SheetCol[]): Promise<Blob> {
  const [ExcelJS, { screenSpeaker }] = await Promise.all([loadExcel(), import('@/infra/i18n/speaker')])
  const wb = new ExcelJS.Workbook()
  wb.creator = 'MyLogistics'
  const ws = wb.addWorksheet(name)
  styleHead(
    ws,
    cols.map(c => ({ label: heading(c), width: c.width ?? 18, note: noteOf(c) || undefined })),
    'FF1E3A8A',
    await screenSpeaker(),
  )
  cols.forEach((c, i) => {
    const column = ws.getColumn(i + 1)
    // a code such as 0012 keeps its zeros
    if (!c.type || c.type === 'text') column.numFmt = '@'
    if (c.type === 'date') column.numFmt = 'yyyy-mm-dd'
    const list = c.type === 'yesno' ? 'Y,N' : c.many ? '' : (c.choices || []).map(x => x.code).join(',')
    // Excel takes no longer list than this
    if (!list || list.length > 250) return
    for (let r = 2; r <= 500; r++)
      ws.getCell(r, i + 1).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${list}"`] }
  })
  const buf = await wb.xlsx.writeBuffer()
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

/** One of the choices by its code or name; null when it is none of them */
const chosen = (c: SheetCol, v: string) =>
  c.choices?.find(x => x.code.toLowerCase() === v.toLowerCase() || x.name?.toLowerCase() === v.toLowerCase())?.code ??
  null

/** The value of a cell as it is sent; null when it does not fit the column */
function valueOf(c: SheetCol, v: string): string | null {
  if (c.type === 'number') return numberText(v)
  if (c.type === 'date') return toIsoDate(v) || null
  if (c.type === 'yesno') return YES.includes(v.toLowerCase()) ? 'Y' : NO.includes(v.toLowerCase()) ? 'N' : null
  if (!c.choices) return v
  if (!c.many) return chosen(c, v)
  const all = v
    .split(/[,;]/)
    .map(x => x.trim())
    .filter(Boolean)
    .map(x => chosen(c, x))
  return all.includes(null) ? null : all.join(',')
}

/** The filled lines of a form. The titles are looked for on the first ten lines, in any order; the ones that must be there and are not are named. */
export function readForm(rows: string[][], cols: SheetCol[]): { rows: SheetRow[]; missing: string[] } {
  const where = (line: string[]) => {
    const titles = line.map(title)
    return cols.map(c => titles.findIndex(x => x === title(c.label) || x === title(c.key)))
  }
  const found = (at: number[]) => at.filter(i => i >= 0).length
  const head = rows
    .slice(0, 10)
    .map((line, i) => ({ i, at: where(line) }))
    .reduce((a, b) => (found(b.at) > found(a.at) ? b : a), { i: -1, at: cols.map(() => -1) })
  const missing = cols.filter((c, i) => c.required && head.at[i] < 0).map(c => c.label)
  if (missing.length) return { rows: [], missing }
  const filled = rows.slice(head.i + 1).flatMap((line, i): SheetRow[] => {
    const one: SheetRow = { row: head.i + i + 2, values: {}, wrong: [] }
    cols.forEach((c, k) => {
      const v = (line[head.at[k]] ?? '').trim()
      if (!v) return
      const value = valueOf(c, v)
      if (value === null) one.wrong.push({ label: c.label, value: v })
      else one.values[c.key] = value
    })
    return Object.keys(one.values).length || one.wrong.length ? [one] : []
  })
  return { rows: filled, missing: [] }
}

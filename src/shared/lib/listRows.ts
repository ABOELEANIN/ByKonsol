// What a list does with the words of its rows: search, order, and the values for a file.
import { inOrder, numberIn } from './sortValue'

export type Sort = { col: string; down: boolean }
/** What a person looks for and in which order */
export type View = { name: string; find: string; sort: Sort | null }
/** The words of one row, cell by cell */
export type RowWords = { key: string; cells: string[] }

/** The rows that have every word that was typed, in the order asked for. Empty cells come last in both directions. */
export function listed(rows: RowWords[], heads: string[], find: string, sort: Sort | null): string[] {
  const words = find.toLowerCase().split(/\s+/).filter(Boolean)
  const hits = rows.filter(r => {
    const text = r.cells.join(' ').toLowerCase()
    return words.every(w => text.includes(w))
  })
  const at = sort ? heads.indexOf(sort.col) : -1
  if (!sort || at < 0) return hits.map(r => r.key)
  const cell = (r: RowWords) => r.cells[at] ?? ''
  return [...hits].sort((a, b) => inOrder(cell(a), cell(b), sort.down)).map(r => r.key)
}

/** The rows for a file: the name of the column and its value, amounts as numbers. Columns without a name are left out. */
export const fileRows = (rows: RowWords[], heads: string[]): Record<string, unknown>[] =>
  rows.map(r =>
    Object.fromEntries(
      heads.map((h, i) => [h, r.cells[i] ?? '']).flatMap(([h, v]) => (h ? [[h, numberIn(v) ?? v]] : [])),
    ),
  )

/** Up, then down, then the order of the page again */
export function nextSort(now: Sort | null, col: string): Sort | null {
  if (now?.col !== col) return { col, down: false }
  return now.down ? null : { col, down: true }
}

const isSort = (v: unknown): v is Sort =>
  !!v && typeof (v as Sort).col === 'string' && typeof (v as Sort).down === 'boolean'

/** The views as they were saved; what is no view is left out */
export function viewsIn(pref: unknown): View[] {
  const list = (pref as { views?: unknown } | null)?.views
  if (!Array.isArray(list)) return []
  return list.flatMap((v: Partial<View> | null) =>
    typeof v?.name === 'string' && typeof v.find === 'string'
      ? [{ name: v.name, find: v.find, sort: isSort(v.sort) ? v.sort : null }]
      : [],
  )
}
/** One name, one view: saving again under the same name replaces it */
export const withView = (views: View[], v: View): View[] =>
  [...views.filter(o => o.name !== v.name), v].sort((a, b) => a.name.localeCompare(b.name))

/** The order of a list that the database sorts, as its functions ask for it */
export const sortArgs = (sort: Sort | null) => ({ p_sort: sort?.col ?? null, p_down: sort?.down ?? false })

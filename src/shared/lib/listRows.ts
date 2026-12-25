// What a list does with the words of its rows: search, order, and the values for a file.

export type Sort = { col: string; down: boolean }
/** What a person looks for and in which order */
export type View = { name: string; find: string; sort: Sort | null }
/** The words of one row, cell by cell */
export type RowWords = { key: string; cells: string[] }

/** 1,234.50 as 1234.50; what is no amount stays as it is */
export function plainAmount(v: string): string {
  const [whole, ...decimals] = v.split('.')
  const [first, ...groups] = whole.split(',')
  const fits =
    groups.length > 0 &&
    decimals.length < 2 &&
    /^-?\d{1,3}$/.test(first) &&
    groups.every(g => /^\d{3}$/.test(g)) &&
    decimals.every(d => /^\d+$/.test(d))
  return fits ? v.replaceAll(',', '') : v
}

/** The number in a cell, or null. A code with a zero in front (007) and a number too long to be exact stay words. */
export function numberIn(v: string): number | null {
  const plain = plainAmount(v)
  if (!/^-?[\d.]{1,15}$/.test(plain) || /^-?0\d/.test(plain)) return null
  const n = Number(plain)
  return Number.isFinite(n) ? n : null
}

const empty = (v: string) => v === '' || v === '—'

function compared(a: string, b: string): number {
  const [x, y] = [numberIn(a), numberIn(b)]
  return x !== null && y !== null ? x - y : a.localeCompare(b, undefined, { numeric: true })
}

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
  return [...hits]
    .sort((a, b) => {
      const [x, y] = [cell(a), cell(b)]
      if (empty(x) || empty(y)) return Number(empty(x)) - Number(empty(y))
      return sort.down ? compared(y, x) : compared(x, y)
    })
    .map(r => r.key)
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

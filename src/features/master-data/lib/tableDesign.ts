// The rules of the table designer of Master Data. No screen code, no database calls.
import { isCompanyAccess, type Access, type Col, type ColType, type Tbl } from '../components/masterTablesShared'

/**
 * A column while it is edited. It has a number of its own, because two columns can have the same name for a moment while a name is
 * typed. The choices of a list stay as they were typed, so that a comma can be typed.
 */
export type DraftCol = { id: number; n: string; t: ColType; ref?: string; choices: string; req?: boolean }

/** A table while it is edited; keys holds the numbers of the key columns, in the order of the key. */
export type Draft = Omit<Tbl, 'cols' | 'key_cols'> & { cols: DraftCol[]; keys: number[] }

export const NO_ACCESS_YET: Access = { lm: 'R', int: 'R', ext: 'R' }

export function toDraft({ cols, key_cols, ...rest }: Tbl): Draft {
  const draft = cols.map(({ n, t, ref, list, req }, id) => ({ id, n, t, ref, req, choices: (list || []).join(', ') }))
  return { ...rest, cols: draft, keys: key_cols.map(k => draft.findIndex(c => c.n === k)).filter(id => id >= 0) }
}

export const columnName = (typed: string): string => typed.toUpperCase().replace(/\s+/g, '_')

const choicesOf = (typed: string): string[] =>
  typed
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)

export const withNewColumn = (d: Draft): Draft => ({
  ...d,
  cols: [...d.cols, { id: Math.max(-1, ...d.cols.map(c => c.id)) + 1, n: '', t: 'text', choices: '' }],
})

export const withColumn = (d: Draft, id: number, change: Partial<DraftCol>): Draft => ({
  ...d,
  cols: d.cols.map(c => (c.id === id ? { ...c, ...change } : c)),
})

export const withoutColumn = (d: Draft, id: number): Draft => ({
  ...d,
  cols: d.cols.filter(c => c.id !== id),
  keys: d.keys.filter(k => k !== id),
})

export const withKey = (d: Draft, id: number, on: boolean): Draft => ({
  ...d,
  keys: on ? [...d.keys, id] : d.keys.filter(k => k !== id),
})

/** One place up (-1) or down (1); at the end of the list nothing changes. */
export function withMoved(d: Draft, id: number, by: 1 | -1): Draft {
  const i = d.cols.findIndex(c => c.id === id)
  const j = i + by
  if (i < 0 || j < 0 || j >= d.cols.length) return d
  const cols = [...d.cols]
  ;[cols[i], cols[j]] = [cols[j], cols[i]]
  return { ...d, cols }
}

const savedColumn = (c: DraftCol): Col => {
  const list = c.t === 'list' ? choicesOf(c.choices) : []
  return {
    n: c.n,
    t: c.t,
    ...(c.ref ? { ref: c.ref } : {}),
    ...(list.length ? { list } : {}),
    ...(c.req ? { req: true } : {}),
  }
}

function problemOf(code: string, title: string, cols: { n: string }[], keys: string[]) {
  if (!/^[A-Z0-9_]{2,12}$/.test(code)) return 'Code: 2–12 capital letters, digits or _'
  if (!title.trim()) return 'Title is required'
  if (!cols.length) return 'Add at least one column'
  if (new Set(cols.map(c => c.n)).size !== cols.length) return 'Column names must be unique'
  return keys.length ? '' : 'Tick at least one key column'
}

/** What is stored, or the reason why the table cannot be saved yet. */
export function toSave(d: Draft) {
  const code = d.code.trim().toUpperCase()
  const cols = d.cols.map(c => ({ ...c, n: columnName(c.n.trim()) })).filter(c => c.n)
  const key_cols = d.keys.flatMap(id => cols.filter(c => c.id === id).map(c => c.n))
  const problem = problemOf(code, d.title, cols, key_cols)
  if (problem) return { problem }
  return {
    rec: {
      code,
      title: d.title.trim(),
      grp: d.grp.trim() || 'Custom',
      kind: d.kind,
      descr: d.descr?.trim() || null,
      cols: cols.map(savedColumn),
      key_cols,
      access: d.access || NO_ACCESS_YET,
      tenant_id: isCompanyAccess(d.access) ? d.tenant_id || null : null,
      position: d.position,
    },
  }
}

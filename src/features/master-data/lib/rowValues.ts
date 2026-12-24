// One row of a Master Data list: from the fields as typed to what is saved.
import { keepCompanyVals } from '../components/CompanyColumns'
import { blank, keyOf, type EditRow, type RowData, type Tbl } from '../components/masterTablesShared'

function typedValue(c: Tbl['cols'][number], raw: RowData[string]) {
  const v = typeof raw === 'string' ? raw.trim() : raw
  return c.t === 'number' && !blank(v) ? Number(v) : v
}

/** The values to save and their key, or what is still wrong. */
export function rowValues(t: Tbl, edit: EditRow): { data: RowData; key: string } | { wrong: string } {
  const data: RowData = keepCompanyVals(edit.row?.data, t.cols)
  for (const c of t.cols) {
    const v = typedValue(c, edit.data[c.n])
    if (Number.isNaN(v)) return { wrong: `${c.n} must be a number` }
    if (!blank(v)) data[c.n] = v
    else if (c.req || t.key_cols.includes(c.n)) return { wrong: `${c.n} is required` }
  }
  const key = keyOf(t, data)
  if (!key) return { wrong: 'The key is empty' }
  if (!edit.tenant) return { wrong: 'Choose the organization this row belongs to' }
  return { data, key }
}

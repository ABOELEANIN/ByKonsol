// What the window for matching columns shows and still needs. No React.
import { FIELDS, type FieldKey, type Mapping } from './ordersMapping'

export const EMPTY_MAPPING: Mapping = { fields: {}, uom: {}, skipNoItemCode: true, headerRow: false }

/** A name for the mapping: the file name without its ending, date and underscores */
export const profileName = (fileName: string) =>
  fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]?\d{4,}.*$/, '')
    .replace(/_/g, ' ')
    .trim() || 'Report'

export const dataRows = (rows: string[][], map: Mapping) => (map.headerRow ? rows.slice(1) : rows)

/** The first three different values of a column */
export function samples(rows: string[][], col: number): string[] {
  const out: string[] = []
  for (const r of rows) {
    const v = (r[col] || '').trim()
    if (v && !out.includes(v)) out.push(v)
    if (out.length >= 3) break
  }
  return out
}

/** Another source for a field: '' for none, 'fixed' for the same value in every row, or a column number */
export function withSource(map: Mapping, k: FieldKey, v: string): Mapping {
  const fields = { ...map.fields }
  if (v === '') delete fields[k]
  else if (v === 'fixed') fields[k] = { fixed: fields[k]?.fixed || '' }
  else fields[k] = { col: Number(v) }
  return { ...map, fields }
}

/** A field that takes the same value for every row is matched once that value is filled in */
const isMatched = (map: Mapping, k: FieldKey) => map.fields[k]?.col != null || !!map.fields[k]?.fixed?.trim()

/** The fields that must be matched before the rows can be checked */
export function stillNeeded(map: Mapping): string[] {
  const none = (...keys: FieldKey[]) => !keys.some(k => isMatched(map, k))
  const when = (wrong: boolean, text: string) => (wrong ? [text] : [])
  return [
    ...FIELDS.filter(f => f.required && f.key !== 'stakeholder_name' && none(f.key)).map(f => f.label),
    ...when(none('stakeholder_name', 'stakeholder_tax_id'), 'External organization name or tax ID'),
    ...when(none('unit_price', 'total_price'), 'Unit price or line total'),
    ...when(none('description', 'description_ar', 'description_en'), 'a description'),
  ]
}

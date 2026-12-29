// The form for goods & services: its columns, and the records that go to public.fn_items_import.
import { LOOKUP_NOTE, type Misfit, type SheetCol, type SheetRecord, type SheetRow } from '@/shared/lib/sheetForm'
import type { Meta } from './itemForm'

const OWN = 'attrs.'
const strings = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])

/** The fields of every organization, then the organization's own columns */
export function itemCols(meta: Meta): SheetCol[] {
  const own = meta.columns.map((c): SheetCol => {
    const type = c.type === 'number' || c.type === 'date' || c.type === 'yesno' ? c.type : 'text'
    const choices = c.type === 'list' ? strings(c.options).map(code => ({ code })) : undefined
    const notes = [c.required && 'Needed for new goods', c.type === 'lookup' && LOOKUP_NOTE].filter(Boolean)
    return { key: OWN + c.key, label: c.label, type, choices, note: notes.join('\n') || undefined }
  })
  return [
    { key: 'item_code', label: 'Goods/Service Code', required: true, width: 22 },
    { key: 'description', label: 'Description', required: true, width: 40 },
    { key: 'description_ar', label: 'Description (Arabic)', width: 40 },
    { key: 'type_code', label: 'Type', choices: meta.types },
    { key: 'base_uom', label: 'Unit', choices: meta.uoms, note: 'Empty means PCS' },
    { key: 'hs_code', label: 'HS Code' },
    { key: 'barcode', label: 'Barcode' },
    { key: 'net_weight_kg', label: 'Net Weight (kg)', type: 'number' },
    { key: 'gross_weight_kg', label: 'Gross Weight (kg)', type: 'number' },
    { key: 'volume_m3', label: 'Volume (m3)', type: 'number' },
    { key: 'is_purchasable', label: 'Purchased', type: 'yesno' },
    { key: 'is_sellable', label: 'Sold', type: 'yesno' },
    { key: 'is_manufacturable', label: 'Made In-house', type: 'yesno' },
    ...own,
  ]
}

const typed = (col: SheetCol | undefined, v: string) =>
  col?.type === 'yesno' ? v === 'Y' : col?.type === 'number' ? Number(v) : v

/** One record for each row. An empty cell is left out: what is there already stays. */
export function itemRecords(rows: SheetRow[], cols: SheetCol[]): SheetRecord[] {
  return rows.map(({ row, values, wrong }) => {
    const data: Record<string, unknown> = {}
    const attrs: Record<string, unknown> = {}
    for (const [key, v] of Object.entries(values)) {
      const value = typed(
        cols.find(c => c.key === key),
        v,
      )
      if (key.startsWith(OWN)) attrs[key.slice(OWN.length)] = value
      else data[key] = value
    }
    const code = (values.item_code || '').toUpperCase()
    const no: Misfit[] = code ? [] : [{ label: 'Goods/Service Code', value: '' }]
    return { row, code, wrong: [...wrong, ...no], data: { ...data, item_code: code, attrs } }
  })
}

// The rules of the goods and services list and of the window of one of them. No React.
import { entryMode, waysOf, type EntryMode } from '@/shared/lib/entryMode'
import { itemDisplayName } from '@/shared/lib/itemName'

/** One item, item type or totals row as the items list reads it. Fields are typed as the screen reads them; a record of one kind leaves the others empty. */
export type ItemRow = {
  approved_at: string
  attrs: Record<string, unknown> | null
  barcode: string
  base_uom: string
  organization_name: string
  organization_uid: string
  created_at: string
  description: string
  description_ar: string
  gross_weight_kg: number | string
  hs_code: string
  hs_desc: string
  is_manufacturable: boolean
  is_purchasable: boolean
  is_sellable: boolean
  item_code: string
  net_weight_kg: number | string
  rows: ItemRow[]
  status: string
  tenant_id: string
  total: number | string
  type_code: string
  type_name: string
  volume_m3: number | string
  /** columns the screen reads by name, such as custom attributes */
  [key: string]: unknown
}

export interface Meta {
  organization_uid: string | null
  tenant_id: string | null
  organization_name: string | null
  can_write: boolean
  /** How goods & services come in: by hand, from a file, or both */
  entry_mode?: EntryMode
  types: { code: string; name: string; name_ar: string; kind: string }[]
  uoms: { code: string; name: string; class: string }[]
  columns: { id?: string; key: string; label: string; type: string; options: unknown; required: boolean }[]
  companies: { tenant_id: string; organization_uid: string; name: string; items: number }[] | null
}

/** Said where goods and services are only uploaded */
export const SOURCE_ONLY =
  'Goods & services are read from a source only. Adding and editing by hand is switched off in Settings.'

/** What the person may do in the list: by hand, from a file, or only look. In the list of all organizations only look. */
export function entryOf(meta: Meta | null, allView: boolean) {
  const ways = waysOf(entryMode(allView ? null : meta?.entry_mode))
  const may = !!meta?.can_write && !allView
  return { ways, canAdd: may && ways.manual, canUpload: may && ways.source }
}
/** May it be changed in its window, and if not why */
export function changeOf(meta: Meta) {
  if (!meta.can_write) return { w: false, why: 'READ ONLY · ONLY YOUR LOGISTICS MANAGER CAN CHANGE GOODS & SERVICES' }
  return meta.entry_mode === 'SOURCE' ? { w: false, why: SOURCE_ONLY } : { w: true, why: '' }
}

/** An organization in a picker: its name and its code (country + tax ID) */
export const orgLabel = (c: { name: string; organization_uid: string }) => `${c.name} · ${c.organization_uid}`

/** What a status may become */
export const NEXT_STATUS: Record<string, string[]> = {
  DRAFT: ['DRAFT', 'PENDING_APPROVAL'],
  PENDING_APPROVAL: ['PENDING_APPROVAL', 'DRAFT', 'ACTIVE'],
  ACTIVE: ['ACTIVE', 'PHASE_OUT', 'OBSOLETE'],
  PHASE_OUT: ['PHASE_OUT', 'ACTIVE', 'OBSOLETE'],
  OBSOLETE: ['OBSOLETE'],
}

/** Any value as the text of a field; nothing for an empty one */
export const s = (v: unknown) => (v === null || v === undefined ? '' : String(v))

export function fmtAttr(v: unknown) {
  if (v === true) return 'Yes'
  if (v === false) return 'No'
  return s(v)
}

/** What the form starts with: the record, with its name in the viewer's language, or an empty one */
export const formOf = (row: ItemRow | null): ItemRow =>
  (row
    ? { ...row, description: itemDisplayName(row), attrs: { ...(row.attrs || {}) } }
    : {
        item_code: '',
        description: '',
        description_ar: '',
        type_code: 'UNSORTED',
        base_uom: 'PCS',
        hs_code: '',
        barcode: '',
        net_weight_kg: '',
        gross_weight_kg: '',
        volume_m3: '',
        is_purchasable: true,
        is_sellable: false,
        is_manufacturable: false,
        attrs: {},
        status: 'ACTIVE',
      }) as ItemRow

const isBlank = (v: unknown) => v === '' || v === null || v === undefined

/** The values of the organization's own columns, or what is wrong with them */
export function attrsOf(f: ItemRow, columns: Meta['columns']): { attrs: Record<string, unknown>; wrong: string } {
  const attrs: Record<string, unknown> = {}
  const empty = columns.find(c => c.required && isBlank(f.attrs?.[c.key]))
  if (empty) return { attrs, wrong: `${empty.label} is required` }
  for (const [k, v] of Object.entries(f.attrs || {})) {
    if (isBlank(v)) continue
    const c = columns.find(x => x.key === k)
    const isNumber = c?.type === 'number'
    if (isNumber && isNaN(Number(v))) return { attrs, wrong: `${c.label} must be a number` }
    attrs[k] = isNumber ? Number(v) : v
  }
  return { attrs, wrong: '' }
}

/** The record as public.fn_item_save takes it */
export const payloadOf = (f: ItemRow, row: ItemRow | null, attrs: Record<string, unknown>) => ({
  item_code: !row ? s(f.item_code).trim().toUpperCase() : row.item_code,
  description: f.description,
  description_ar: f.description_ar,
  type_code: f.type_code,
  base_uom: f.base_uom,
  hs_code: f.hs_code,
  barcode: f.barcode,
  net_weight_kg: s(f.net_weight_kg),
  gross_weight_kg: s(f.gross_weight_kg),
  volume_m3: s(f.volume_m3),
  is_purchasable: !!f.is_purchasable,
  is_sellable: !!f.is_sellable,
  is_manufacturable: !!f.is_manufacturable,
  attrs,
  status: f.status,
})

export const typeName = (meta: Meta, code: string) => meta.types.find(t => t.code === code)?.name || code

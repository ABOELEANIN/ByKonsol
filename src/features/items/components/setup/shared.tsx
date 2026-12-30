// Item setup: shared types, lists and small building blocks used by every tab.
import { searchItemList } from '../../data/items'
import { useEffect, useState, type ReactNode } from 'react'
import { C, Panel, exo, mono } from '@/shared/ui/kit'
import { rowsOf, unread } from '@/shared/lib/answers'
import type { Db } from '@/infra/supabase/types'

/** One record of the Item Setup screen: an item, price, tax code, stock line, pack, variant, routing or file. Fields are typed as the screen reads them; a record of one kind leaves the others empty. */
export type SetupRow = {
  active: boolean
  axes: SetupRow[]
  axis: string
  balances: SetupRow[]
  barcode: string
  below_reorder: SetupRow[]
  billing_basis: string
  billing_period: string
  bin: string
  bin_code: string
  brand: string
  by: Record<string, number | string>
  can_write: boolean
  categories: SetupRow[]
  category_code: string
  code: string
  cogs_account: string
  color_hex: string
  companies: SetupRow[]
  organization_name: string
  organization_uid: string
  component: string
  cost_per_hour: number | string
  countries: SetupRow[]
  country_code: string
  created: string
  created_by: string
  currencies: string[]
  currency: string
  customers: SetupRow[]
  default_bin: string
  default_duration: number | string
  default_origin_country: string
  default_price_list: string
  description: string
  dg_class: string
  doc_type: string
  duration_unit: string
  effective_from: string
  effective_to: string
  einvoice_code: string
  einvoice_code_type: string
  einvoice_type: string
  expense_account: string
  expiry: string
  export_control_class: string
  export_licence_required: boolean
  file_kind: string
  file_name: string
  files: SetupRow[]
  from: string
  gross_weight_kg: number | string
  height_m: number | string
  id: number
  incl_tax: boolean
  inventory_account: string
  is_default: boolean
  is_dual_use: boolean
  is_hazardous: boolean
  is_platform_admin: boolean
  is_primary: boolean
  is_purchase: boolean
  is_service: boolean
  is_subscription: boolean
  is_template: boolean
  item: SetupRow | null
  item_code: string
  item_name: string
  items: SetupRow[]
  kind: string
  label: string
  label_ar: string
  label_en: string
  last: string
  last_move_at: string
  length_m: number | string
  line_no: number | string
  lines: SetupRow[]
  list: string
  lot: string
  lot_no: string
  lot_tracked: boolean
  manfacture: SetupRow | null
  manufacturer_name: string
  manufacturer_part_no: string
  manufacturer_partner_uid: string
  max_stack: number | string
  min_qty: number | string
  move_type: string
  moved_at: string
  moves: SetupRow[]
  name: string
  name_ar: string
  name_en: string
  note: string
  on_hand: number | string
  operation: string
  pack_code: string
  pack_item: string
  packing_group: string
  packs: SetupRow[]
  pantone: string
  parent: string
  parent_code: string
  partner_name: string
  partner_uid: string
  per_qty: number | string
  price: number | string
  price_lists: SetupRow[]
  prices: SetupRow[]
  priority: number | string
  purchase_tax_code: string
  qty: number | string
  qty_in_base: number | string
  qty_on_hand: number | string
  rate_pct: number | string
  ratio: number | string
  recipe_id: number
  recipes: SetupRow[]
  ref: string
  regime: string
  place: string
  reorder_point: number | string
  reorder_qty: number | string
  revenue_account: string
  routing_code: string
  routings: SetupRow[]
  row_key: string
  run_minutes: number | string
  scale: string
  scales: SetupRow[]
  serial_tracked: boolean
  service: SetupRow | null
  services: SetupRow[]
  site: string
  site_code: string
  sites: SetupRow[]
  size_bytes: number | string
  sort: number | string
  source_doc_ref: string
  source_doc_type: string
  stackable: boolean
  status: string
  step_no: number | string
  steps: SetupRow[]
  stock: SetupRow[]
  storage_path: string
  substitute_for: string[]
  substitutes: SetupRow[]
  svc_row_key: string
  svc_tenant_id: string
  tax_code: string
  tax_codes: SetupRow[]
  tax_kind: string
  tenant_id: string
  to: string
  to_site: string
  trade: SetupRow | null
  type: string
  type_code: string
  type_kind: string
  types: SetupRow[]
  uid: string
  un_number: string
  unit: string
  unit_cost: number | string
  units: SetupRow[]
  uom: string
  updated_at: string
  updated_by: string
  uploaded_at: string
  uploaded_by: string
  value_code: string
  /** an axis's value codes (text) or a list's values (records) */
  values: unknown[]
  variants: SetupRow[]
  width_m: number | string
  work_center: string
  /** columns the screen reads by name, such as custom attributes */
  [key: string]: unknown
}
export type Any = SetupRow

/** Treat a partly filled form or list record as a row (a new record starts with only some fields). */
export const asRow = (o: object): Any => o as Any
export type Tab = 'details' | 'categories' | 'prices' | 'stock' | 'variants' | 'routings' | 'tax'
export const s = (v: unknown) => (v === null || v === undefined ? '' : String(v))
export const lab = { fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.04em' } as const
export const fmt = (v: unknown) => {
  const n = Number(v)
  return v !== null && v !== '' && isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 4 }) : s(v)
}
export const codeOf = (v: string, max = 40) =>
  v
    .toUpperCase()
    .replace(/[^A-Z0-9._/-]/g, '')
    .slice(0, max)
export const BILLING = [
  'FIXED',
  'HOUR',
  'DAY',
  'WEEK',
  'MONTH',
  'PER_SHIPMENT',
  'PER_KM',
  'PER_KG',
  'PER_CBM',
  'PER_CONTAINER',
  'PER_UNIT',
  'PERCENT',
]
export const BILLING_LABEL: Record<string, string> = {
  FIXED: 'Fixed price',
  HOUR: 'Per hour',
  DAY: 'Per day',
  WEEK: 'Per week',
  MONTH: 'Per month',
  PER_SHIPMENT: 'Per shipment',
  PER_KM: 'Per km',
  PER_KG: 'Per kg',
  PER_CBM: 'Per m³',
  PER_CONTAINER: 'Per container',
  PER_UNIT: 'Per unit',
  PERCENT: 'Percent of value',
}
export const DUR_UNITS = ['MINUTE', 'HOUR', 'DAY', 'WEEK', 'MONTH']
export const PERIODS = ['WEEK', 'MONTH', 'QUARTER', 'HALF_YEAR', 'YEAR']
export const DG_CLASSES = [
  '1',
  '1.1',
  '1.2',
  '1.3',
  '1.4',
  '1.5',
  '1.6',
  '2.1',
  '2.2',
  '2.3',
  '3',
  '4.1',
  '4.2',
  '4.3',
  '5.1',
  '5.2',
  '6.1',
  '6.2',
  '7',
  '8',
  '9',
]
export const MOVE_TYPES = [
  'OPENING',
  'RECEIPT',
  'ISSUE',
  'TRANSFER',
  'ADJUST',
  'PRODUCE',
  'CONSUME',
  'RETURN_IN',
  'RETURN_OUT',
  'SCRAP',
]
export const MOVE_LABEL: Record<string, string> = {
  OPENING: 'Opening balance',
  RECEIPT: 'Receipt',
  ISSUE: 'Issue',
  TRANSFER: 'Transfer to another site',
  ADJUST: 'Adjustment (+ or −)',
  PRODUCE: 'Produced',
  CONSUME: 'Consumed in production',
  RETURN_IN: 'Customer return',
  RETURN_OUT: 'Return to supplier',
  SCRAP: 'Scrap',
}
export const FILE_KINDS = ['PHOTO', 'DATASHEET', 'MSDS', 'CERTIFICATE', 'DRAWING', 'MANUAL', 'OTHER']
export const AXIS_KINDS = ['SIZE', 'COLOUR', 'LENGTH', 'WIDTH', 'FIT', 'OTHER']
export const opt = (xs: string[], lbl?: Record<string, string>) => xs.map(x => ({ value: x, label: lbl?.[x] || x }))
export const inp = {
  fontFamily: mono,
  fontSize: 13,
  width: '100%',
  padding: '7px 9px',
  borderRadius: 6,
  border: `1px solid ${C.border}`,
  background: 'transparent',
  color: C.text,
  outline: 'none',
} as const
export const grid = (cols: number) =>
  ({ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 12 }) as const

export function Section({
  title,
  sub,
  right,
  children,
}: {
  title: string
  sub?: string
  right?: ReactNode
  children: ReactNode
}) {
  return (
    <Panel>
      <div
        style={{
          padding: '10px 16px',
          borderBottom: `1px solid ${C.border}`,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <span style={{ fontFamily: mono, fontSize: 12, color: C.text, letterSpacing: '0.05em' }}>{title}</span>
        {sub && <span style={lab}>{sub}</span>}
        <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>{right}</span>
      </div>
      <div style={{ padding: 16 }}>{children}</div>
    </Panel>
  )
}

export function Check({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <label
      style={{ ...lab, display: 'inline-flex', gap: 6, alignItems: 'center', cursor: disabled ? 'default' : 'pointer' }}
    >
      <input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

export function Search({
  rpc,
  supabase,
  tenant,
  value,
  onPick,
  disabled,
  placeholder,
  render,
  keyOf,
}: {
  rpc: string
  supabase: Db
  tenant: string | null
  value: string
  onPick: (h: Any) => void
  disabled?: boolean
  placeholder?: string
  render: (h: Any) => ReactNode
  keyOf: (h: Any) => string
}) {
  const [q, setQ] = useState(value)
  const [hits, setHits] = useState<Any[]>([])
  const [why, setWhy] = useState('')
  const [show, setShow] = useState(false)
  useEffect(() => {
    setQ(value)
  }, [value])
  useEffect(() => {
    if (!show) {
      setHits([])
      setWhy('')
      return
    }
    let live = true
    const t = setTimeout(async () => {
      const answer = await searchItemList(supabase, rpc, tenant, q.trim() || null)
      if (!live) return
      setWhy(unread(answer))
      setHits(rowsOf<Any>(answer.data))
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q, show, supabase, tenant, rpc])
  /** The keyboard or a click went elsewhere, not to one of the hits: words that were not picked give way to what is chosen. */
  const leave = () => {
    setShow(false)
    setQ(value)
  }
  return (
    <div style={{ position: 'relative' }} onBlur={e => e.currentTarget.contains(e.relatedTarget) || leave()}>
      <input
        value={q}
        disabled={disabled}
        onChange={e => {
          setQ(e.target.value)
          setShow(true)
        }}
        onFocus={() => setShow(true)}
        placeholder={placeholder || 'Code or words…'}
        style={inp}
      />
      {why && (
        <div role="alert" style={{ fontFamily: exo, fontSize: 12, color: C.red, marginTop: 4 }}>
          {why}
        </div>
      )}
      {show && hits.length > 0 && (
        <div
          style={{
            position: 'absolute',
            zIndex: 40,
            top: '100%',
            insetInlineStart: 0,
            minWidth: 380,
            maxHeight: 280,
            overflow: 'auto',
            background: C.surface,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
          }}
        >
          {hits.map(h => (
            <button
              key={keyOf(h)}
              type="button"
              onClick={() => {
                onPick(h)
                setShow(false)
              }}
              style={{
                padding: '6px 10px',
                cursor: 'pointer',
                background: 'transparent',
                border: 'none',
                borderBottom: `1px solid ${C.border}`,
                textAlign: 'start',
                width: '100%',
                display: 'flex',
                gap: 8,
                alignItems: 'center',
              }}
            >
              {render(h)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export type P = {
  meta: Any
  supabase: Db
  tenant: string | null
  flash: (m: string, ok?: boolean) => void
  reloadMeta: () => void
}

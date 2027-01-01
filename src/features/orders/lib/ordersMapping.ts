'use client'
/** Column mapping for large system reports (Oracle, SAP, any ERP export): map once, save, apply to every row in the browser. */
import { toIsoDate } from '@/shared/lib/sheet'
import { billingIn } from './billing'
import type { OrderKind, OrderLineIn, ParsedOrder } from './ordersExcel'
import { numberLines } from './ordersBulk'

export type FieldKey =
  | 'order_no'
  | 'order_date'
  | 'stakeholder_name'
  | 'stakeholder_tax_id'
  | 'stakeholder_country'
  | 'billing_name'
  | 'billing_tax_id'
  | 'billing_country'
  | 'incoterm'
  | 'currency'
  | 'approved_on'
  | 'approved_by'
  | 'approval_ref'
  | 'ready_on'
  | 'line_no'
  | 'item_code'
  | 'description'
  | 'description_ar'
  | 'description_en'
  | 'uom'
  | 'qty'
  | 'hs_code'
  | 'unit_price'
  | 'total_price'
type Source = { col?: number; fixed?: string }
export type Mapping = {
  fields: Partial<Record<FieldKey, Source>>
  uom: Record<string, string> // source UOM text (upper case) -> portal code
  skipNoItemCode: boolean
  headerRow: boolean
}
export const FIELDS: { key: FieldKey; label: string; required?: boolean; hint?: string }[] = [
  { key: 'order_no', label: 'Order number', required: true },
  { key: 'order_date', label: 'Order date', required: true },
  { key: 'stakeholder_name', label: 'External organization name', required: true },
  {
    key: 'stakeholder_tax_id',
    label: 'External organization tax ID',
    hint: 'Empty gives a temporary ID until verified',
  },
  { key: 'stakeholder_country', label: 'External organization country', hint: 'Two letters; empty means EG' },
  {
    key: 'billing_name',
    label: 'Organization on the bill: name',
    hint: 'Only when it is not the external organization itself',
  },
  { key: 'billing_tax_id', label: 'Organization on the bill: tax ID' },
  { key: 'billing_country', label: 'Organization on the bill: country', hint: 'Two letters; empty means EG' },
  { key: 'incoterm', label: 'Incoterm' },
  { key: 'currency', label: 'Currency' },
  { key: 'approved_on', label: 'Approved on', hint: 'The day of the approval in your ERP' },
  { key: 'approved_by', label: 'Approved by' },
  { key: 'approval_ref', label: 'Approval number' },
  { key: 'ready_on', label: 'Readiness day', hint: 'The day the goods are ready to leave' },
  { key: 'line_no', label: 'Line number', hint: 'Empty numbers the lines 1, 2, 3 within each order' },
  { key: 'item_code', label: 'Internal goods/service code', required: true },
  { key: 'description', label: 'Description (Arabic or English, detected)' },
  { key: 'description_ar', label: 'Description (Arabic)' },
  { key: 'description_en', label: 'Description (English)' },
  { key: 'uom', label: 'UOM', required: true },
  { key: 'qty', label: 'Quantity', required: true },
  { key: 'hs_code', label: 'HS code' },
  { key: 'unit_price', label: 'Unit price', hint: 'If empty, total ÷ quantity' },
  { key: 'total_price', label: 'Line total' },
]

// ---------- reading ----------
/** A first row that is all text, mostly distinct and not like the rows under it is a header row. */
export function looksLikeHeader(rows: string[][]) {
  if (rows.length < 2) return false
  const h = rows[0].filter(Boolean)
  if (h.length < 2) return false
  const textish = h.filter(v => !/^[-\d.,/: ]+$/.test(v) && !/^\d{1,2}-[A-Za-z]{3}-\d{2,4}$/.test(v)).length
  return textish / h.length > 0.8 && new Set(h.map(v => v.toLowerCase())).size === h.length
}
export const colName = (i: number) => {
  let s = '',
    n = i + 1
  while (n > 0) {
    const m = (n - 1) % 26
    s = String.fromCharCode(65 + m) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}
export const signatureOf = (rows: string[][], header: boolean) => {
  const n = Math.max(...rows.slice(0, 50).map(r => r.length))
  return header ? `${n}|${rows[0].map(v => v.trim().toLowerCase()).join('|')}`.slice(0, 2000) : `${n}|noheader`
}

// ---------- suggestions from column titles ----------
const SYN: Partial<Record<FieldKey, RegExp>> = {
  order_no: /^(po|so|purchase order|sales order|order)[ _.#-]*(no|num|number|#)?$|^po_num$|^رقم (أمر|امر)/i,
  order_date: /(po|order|so)[ _]*(issuance|issue|creation)?[ _]*date|^date$|تاريخ (أمر|امر)/i,
  stakeholder_name:
    /(vendor|supplier|customer|client|partner|stakeholder|external organi[sz]ation)[ _]*name|^(vendor|supplier|customer|client|partner|external organi[sz]ation)$|(المورد|العميل)/i,
  stakeholder_tax_id: /tax|vat|registration|رقم ضريبي|البطاقة الضريبية/i,
  stakeholder_country: /country|الدولة/i,
  incoterm: /incoterm|delivery term|شروط التسليم/i,
  currency: /^curr|currency|العملة/i,
  approved_on: /^(approved on|approval date|approved date|release date)$|تاريخ (الاعتماد|الموافقة)/i,
  approved_by: /^(approved by|approver|released by)$|(اعتمده|المعتمد)/i,
  approval_ref: /^(approval|release)[ _]*(no|number|ref|reference|id)$|رقم (الاعتماد|الموافقة)/i,
  ready_on: /^(ready (on|date|day)|readiness (date|day)|goods ready( date)?|cargo ready( date)?|crd)$|تاريخ الجاهزية/i,
  line_no: /^(po )?line[ _]*(no|num|number)?$|^item no$|^line$/i,
  item_code: /item[ _]*(number|code|no)|goods\/service[ _]*code|sku|part[ _]*(no|number)|material|كود الصنف/i,
  description: /^(item|goods\/service)[ _]*description$|^description$|الوصف|البيان/i,
  uom: /^uom$|unit of measure|^unit$|الوحدة/i,
  qty: /(po )?quantity$|^qty|الكمية/i,
  hs_code: /hs|tariff|البند الجمركي/i,
  unit_price: /^unit[ _]*price$|^price$|سعر الوحدة/i,
  total_price: /^total[ _]*price$|^amount$|^line total$|الإجمالي/i,
}
// "Bill to" on a purchase order is the own organization, so only a sales order reads it
const BILLED: Partial<Record<FieldKey, RegExp>> = {
  billing_name: /^(billed by|invoiced by|billing (party|organi[sz]ation))([ _]*name)?$/i,
  billing_tax_id: /^(billed by|invoiced by|billing (party|organi[sz]ation))[ _]*(tax|vat)/i,
  billing_country: /^(billed by|invoiced by|billing (party|organi[sz]ation))[ _]*country/i,
}
const BILLED_TO: Partial<Record<FieldKey, RegExp>> = {
  billing_name: /^(bill|invoice|billed|billing)[ _-]?(to|party)([ _]*(name|customer))?$/i,
  billing_tax_id: /^(bill|invoice|billed|billing)[ _-]?(to|party)[ _]*(tax|vat)/i,
  billing_country: /^(bill|invoice|billed|billing)[ _-]?(to|party)[ _]*country/i,
}
export function suggestFromHeader(header: string[], kind?: OrderKind): Mapping['fields'] {
  const out: Mapping['fields'] = {}
  const used = new Set<number>()
  const words = { ...SYN, ...(kind === 'SO' ? BILLED_TO : BILLED) }
  // first the organization on the bill, whose titles also look like those of the external organization
  const fields = [...FIELDS].sort((a, b) => Number(b.key.startsWith('billing')) - Number(a.key.startsWith('billing')))
  for (const f of fields) {
    const re = words[f.key]
    if (!re) continue
    const i = header.findIndex((h, k) => !used.has(k) && re.test(h.trim()))
    if (i >= 0) {
      out[f.key] = { col: i }
      used.add(i)
    }
  }
  return out
}

// ---------- UOM ----------
// Report unit text -> portal codes to try, best first (Master Data UOM codes first, older short codes after)
const UOM_SYN: Record<string, string[]> = {}
const syn = (codes: string[], ...names: string[]) => {
  for (const n of names) UOM_SYN[n] = codes
}
syn(['PCS', 'PC'], 'EACH', 'EA', 'PC', 'PCS', 'PIECE', 'PIECES', 'NOS', 'NO', 'UNIT', 'UNITS', 'قطعة')
syn(['HUR', 'PCS'], 'HOUR', 'HOURS', 'HR', 'HRS', 'HUR')
syn(['LMS', 'LS', 'PCS'], 'LE', 'EGP', 'LOT', 'JOB', 'SERVICE', 'LUMP SUM', 'LS', 'LMS')
syn(['KGM', 'KG'], 'KILOGRAM', 'KILOGRAMS', 'KG', 'KGS', 'KILO', 'كيلو')
syn(['GRM', 'KGM', 'KG'], 'GRM', 'GRAM', 'GRAMS', 'G', 'GR')
syn(['MTN', 'TNE', 'TON'], 'TON', 'TONS', 'TONNE', 'MT', 'METRIC TON', 'TNE', 'MTN')
syn(['MTR', 'M'], 'METER', 'METERS', 'METRE', 'M', 'MTR', 'متر', 'MILLIMETER', 'MM')
syn(['CMT', 'MTR'], 'CENTIMETER', 'CENTIMETRE', 'CM', 'CMT')
syn(['CMK', 'MTK'], 'CM2', 'CMK', 'SQUARE CENTIMETER')
syn(['MTK'], 'M2', 'SQM', 'SQUARE METER', 'SQUARE METRE')
syn(['LTR'], 'LITER', 'LITRE', 'LITERS', 'L', 'LT', 'LTR')
syn(['GLN', 'LTR'], 'GALON', 'GALLON', 'GAL', 'GLN')
syn(['CMQ', 'CBM'], 'CM3', 'CMQ', 'CUBIC CENTIMETER')
syn(['CBM'], 'METER CUBE', 'M3', 'CUBIC', 'CBM')
syn(['BOX', 'CTN'], 'BOX', 'BOXES', 'BOX-100', 'BOX-1000')
syn(['CTN'], 'CARTON', 'CARTONS', 'CTN')
syn(['ROL'], 'ROLL', 'ROLLS', 'ROL')
syn(['PLT'], 'PALLET', 'PALLETS', 'PLT')
syn(['SET'], 'SET', 'SETS')
syn(['PAR'], 'PAIR', 'PAIRS', 'PR')
syn(['PK', 'CTN'], 'PACK', 'PACKET', 'PK')
export function suggestUom(v: string, codes: string[]): string {
  const k = v.trim().toUpperCase()
  const strip = k.replace(/[^A-Z0-9]/g, '')
  for (const c of [...(UOM_SYN[k] || []), ...(UOM_SYN[strip] || [])]) if (codes.includes(c)) return c
  if (codes.includes(k)) return k
  if (codes.includes(strip)) return strip
  return ''
}

// ---------- values ----------
const num = (v: string) => {
  const t = (v || '').replace(/[,\s]/g, '')
  return t === '' ? NaN : Number(t)
}
const ARABIC = /[؀-ۿ]/

export type ApplyResult = {
  orders: ParsedOrder[]
  stats: { rows: number; noOrder: number; noItem: number; duplicates: number; lines: number }
}

/** Reads one field of a row: the value that was fixed for all, or the text of the mapped column. */
type Get = (k: FieldKey) => string
const reader =
  (map: Mapping, r: string[]): Get =>
  k => {
    const s = map.fields[k]
    if (s?.fixed != null && s.fixed !== '') return s.fixed
    return s?.col != null ? (r[s.col] ?? '').trim() : ''
  }

/** The description in both languages; a column with either language goes to the one it is written in. */
function descriptionsOf(get: Get) {
  const either = get('description')
  const isArabic = ARABIC.test(either)
  return {
    description_ar: get('description_ar') || (isArabic ? either : ''),
    description_en: get('description_en') || (isArabic ? '' : either),
  }
}
/** The price of one; worked out from the total when only that is given. */
function priceOf(get: Get, qty: number) {
  const price = num(get('unit_price'))
  const total = num(get('total_price'))
  return !(price >= 0) && total >= 0 && qty > 0 ? Math.round((total / qty) * 10000) / 10000 : price
}
function lineOf(get: Get, map: Mapping): OrderLineIn {
  const uom = get('uom').toUpperCase()
  const qty = num(get('qty'))
  return {
    line_no: Number.parseInt(get('line_no'), 10) || 0,
    item_code: get('item_code'),
    ...descriptionsOf(get),
    uom: map.uom[uom] ?? uom,
    qty,
    hs_code: get('hs_code'),
    unit_price: priceOf(get, qty),
  }
}
const orderOf = (get: Get, row: number): ParsedOrder => ({
  row,
  problems: [],
  order_no: get('order_no'),
  order_date: toIsoDate(get('order_date')),
  incoterm: get('incoterm').toUpperCase(),
  currency: get('currency').toUpperCase().slice(0, 3),
  // not in the report: the approval of an order that is here already stays
  approved_on: toIsoDate(get('approved_on')) || undefined,
  approved_by: get('approved_by') || undefined,
  approval_ref: get('approval_ref') || undefined,
  ready_on: toIsoDate(get('ready_on')) || undefined,
  stakeholder: {
    tax_id: get('stakeholder_tax_id'),
    name: get('stakeholder_name'),
    country: (get('stakeholder_country') || 'EG').toUpperCase().slice(0, 2),
  },
  billing: billingIn(get('billing_tax_id'), get('billing_name'), get('billing_country')),
  lines: [],
})

/** Turns every row into order lines with the mapping. Rows without an order number are counted and left out. */
export function applyMapping(rows: string[][], map: Mapping): ApplyResult {
  const body = map.headerRow ? rows.slice(1) : rows
  const orders = new Map<string, ParsedOrder>()
  const seen = new Set<string>()
  const stats = { rows: body.length, noOrder: 0, noItem: 0, duplicates: 0, lines: 0 }
  for (const r of body) {
    const get = reader(map, r)
    if (!get('order_no')) {
      stats.noOrder++
      continue
    }
    if (!get('item_code') && map.skipNoItemCode) {
      stats.noItem++
      continue
    }
    const line = lineOf(get, map)
    const key = `${get('order_no')}|${get('stakeholder_tax_id') || get('stakeholder_name')}`.toUpperCase()
    const { line_no, item_code, description_ar, description_en, uom, qty, unit_price } = line
    const print = [key, line_no, item_code, description_ar, description_en, uom, qty, unit_price].join('|')
    if (seen.has(print)) {
      stats.duplicates++
      continue
    }
    seen.add(print)
    const o = orders.get(key) ?? orderOf(get, orders.size + 1)
    orders.set(key, o)
    o.order_date ||= toIsoDate(get('order_date'))
    o.lines.push(line)
    stats.lines++
  }
  const made = Array.from(orders.values())
  made.forEach(numberLines)
  return { orders: made, stats }
}

/** Distinct UOM texts in the mapped column, most used first. */
export function distinctUoms(rows: string[][], map: Mapping) {
  const s = map.fields.uom
  if (!s || s.col == null) return [] as { value: string; count: number }[]
  const c = new Map<string, number>()
  for (const r of map.headerRow ? rows.slice(1) : rows) {
    const v = (r[s.col] || '').trim().toUpperCase()
    if (v) c.set(v, (c.get(v) || 0) + 1)
  }
  return Array.from(c.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count)
}

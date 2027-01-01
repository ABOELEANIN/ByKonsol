'use client'
/** Excel form for purchase and sales orders: two tabs, Header and Detail. Runs in the browser. */
import { BILLING, billingCells, billingIn, type Billing } from './billing'
import type { Order } from './ordersShared'
import { loadExcel, cellText, styleHead, type Worksheet } from '@/shared/lib/excel'

export type OrderKind = 'PO' | 'SO'
export const KIND_LABEL: Record<
  OrderKind,
  { one: string; many: string; no: string; date: string; party: string; file: string }
> = {
  PO: {
    one: 'Purchase order',
    many: 'Purchase orders',
    no: 'Purchase Order Number',
    date: 'Purchase Order Date',
    party: 'Supplier',
    file: 'Purchase_Orders',
  },
  SO: {
    one: 'Sales order',
    many: 'Sales orders',
    no: 'Sales Order Number',
    date: 'Sales Order Date',
    party: 'Customer',
    file: 'Sales_Orders',
  },
}

export interface OrderLineIn {
  line_no: number
  item_code: string
  description_ar: string
  description_en: string
  uom: string
  qty: number
  hs_code: string
  unit_price: number
}
interface OrderIn {
  id?: string
  stakeholder_id?: string
  partner_key?: string
  stakeholder?: { tax_id: string; name: string; country: string; category?: string }
  order_no: string
  order_date: string
  incoterm: string
  currency: string
  notes?: string
  approved_on?: string
  approved_by?: string
  approval_ref?: string
  ready_on?: string
  billing?: Billing | null
  lines: OrderLineIn[]
}

const HEADER_COLS = (k: OrderKind) => [
  {
    key: 'order_no',
    label: `${KIND_LABEL[k].no} *`,
    width: 24,
    note: 'Your order number. Detail rows use the same number.',
  },
  { key: 'order_date', label: `${KIND_LABEL[k].date} *`, width: 20, note: 'A date, for example 2026-12-01.' },
  {
    key: 'tax_id',
    label: 'External Organization Tax ID *',
    width: 34,
    note: 'The tax ID of the external organization. An unknown tax ID asks the Logistics Manager to approve a new external organization.',
  },
  { key: 'name', label: 'External Organization Name', width: 32, note: 'Needed only for a new external organization.' },
  {
    key: 'country',
    label: 'External Organization Country',
    width: 32,
    note: 'Two letters, for example EG, CN, TR. Empty means EG.',
  },
  { key: 'incoterm', label: 'Incoterm', width: 12, note: 'Optional. Pick from the list.' },
  { key: 'currency', label: 'Currency', width: 12, note: 'Optional, for example USD, EUR, EGP.' },
  {
    key: 'approved_on',
    label: 'Approved On',
    width: 16,
    note: 'The day the order was approved in your ERP. Empty: the day of the upload.',
  },
  {
    key: 'approved_by',
    label: 'Approved By',
    width: 24,
    note: 'Who approved it there. Empty: the person who uploads the file.',
  },
  { key: 'approval_ref', label: 'Approval Number', width: 20, note: 'The number of the approval in your ERP.' },
  {
    key: 'ready_on',
    label: 'Ready On',
    width: 16,
    note: 'The day the goods are ready to leave. Empty: not known yet.',
  },
  {
    key: 'billing_tax_id',
    label: `${BILLING[k].column} Tax ID`,
    width: 24,
    note: BILLING[k].hint,
  },
  {
    key: 'billing_name',
    label: `${BILLING[k].column} Name`,
    width: 32,
    note: 'Needed only for a new external organization.',
  },
  {
    key: 'billing_country',
    label: `${BILLING[k].column} Country`,
    width: 16,
    note: 'Two letters, for example EG, CN, TR. Empty means EG.',
  },
]
const BILL_KEYS = ['billing_tax_id', 'billing_name', 'billing_country']
const DETAIL_COLS = (k: OrderKind) => [
  { key: 'order_no', label: `${KIND_LABEL[k].no} *`, width: 24, note: 'Must match an order number on the Header tab.' },
  { key: 'line_no', label: 'Line no *', width: 10, note: '1, 2, 3 … within each order.' },
  { key: 'item_code', label: 'Internal goods/service code *', width: 22 },
  {
    key: 'description_ar',
    label: 'Goods/Service Description (Arabic)',
    width: 34,
    note: 'Arabic or English description is required.',
  },
  { key: 'description_en', label: 'Goods/Service Description (English)', width: 34 },
  { key: 'uom', label: 'Goods/Service UOM *', width: 12, note: 'Pick from the list.' },
  { key: 'qty', label: 'Goods/Service QTY *', width: 12 },
  { key: 'hs_code', label: 'Goods/Service HS Code', width: 16 },
  { key: 'unit_price', label: 'Goods/Service Unit Price *', width: 16 },
  { key: 'total', label: 'Total Goods/Service Price', width: 18, note: 'Calculated: QTY × Unit Price.' },
]

interface OrderOut extends Omit<OrderIn, 'billing'> {
  stakeholder_tax: string
  stakeholder_name: string
  stakeholder_country: string
  billing?: Order['billing']
}

/** Empty in the file: the readiness day that somebody entered in the app stays */
const readyOf = (value: Parameters<typeof dateOf>[0]) => dateOf(value) || undefined

function addOrder(h: Worksheet, d: Worksheet, o: OrderOut) {
  h.addRow([
    o.order_no,
    o.order_date ? new Date(`${o.order_date}T00:00:00Z`) : '',
    o.stakeholder_tax,
    o.stakeholder_name,
    o.stakeholder_country,
    o.incoterm,
    o.currency || '',
    o.approved_on ? new Date(`${o.approved_on}T00:00:00Z`) : '',
    o.approved_by || '',
    o.approval_ref || '',
    o.ready_on ? new Date(`${o.ready_on}T00:00:00Z`) : '',
    ...billingCells(o.billing),
  ])
  for (const l of o.lines)
    d.addRow([
      o.order_no,
      l.line_no,
      l.item_code,
      l.description_ar,
      l.description_en,
      l.uom,
      l.qty,
      l.hs_code,
      l.unit_price,
      null,
    ])
}

/** Builds the form. With orders it is an export the same shape as the form. */
export async function buildOrderWorkbook(
  kind: OrderKind,
  incoterms: string[],
  uoms: string[],
  orders: OrderOut[] = [],
) {
  const [ExcelJS, { screenSpeaker }] = await Promise.all([loadExcel(), import('@/infra/i18n/speaker')])
  const say = await screenSpeaker()
  const wb = new ExcelJS.Workbook()
  wb.creator = 'MyLogistics'
  const hc = HEADER_COLS(kind),
    dc = DETAIL_COLS(kind)
  const h = wb.addWorksheet('Header'),
    d = wb.addWorksheet('Detail')
  styleHead(h, hc, 'FF1E3A8A', say)
  styleHead(d, dc, 'FF0F766E', say)

  for (const o of orders) addOrder(h, d, o)
  const hRows = Math.max(200, h.rowCount + 50),
    dRows = Math.max(1000, d.rowCount + 200)
  const list = (items: string[]) => `"${items.join(',')}"`
  for (let r = 2; r <= hRows; r++) {
    h.getCell(r, 2).numFmt = 'yyyy-mm-dd'
    h.getCell(r, 2).dataValidation = {
      type: 'date',
      operator: 'greaterThan',
      allowBlank: true,
      formulae: [new Date('2000-01-01')],
      showErrorMessage: true,
      errorTitle: say('Date'),
      error: say('Type a date, for example 2026-12-01'),
    }
    if (incoterms.length)
      h.getCell(r, 6).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [list(incoterms)],
        showErrorMessage: true,
        errorTitle: say('Incoterm'),
        error: say('Pick an Incoterm from the list'),
      }
    h.getCell(r, 3).numFmt = '@'
    h.getCell(r, 12).numFmt = '@'
  }
  for (let r = 2; r <= dRows; r++) {
    if (uoms.length && list(uoms).length < 255)
      d.getCell(r, 6).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [list(uoms)],
        showErrorMessage: true,
        errorTitle: say('UOM'),
        error: say('Pick a UOM from the list'),
      }
    d.getCell(r, 2).dataValidation = {
      type: 'whole',
      operator: 'greaterThan',
      allowBlank: true,
      formulae: [0],
      showErrorMessage: true,
      error: say('Line No is a whole number from 1'),
    }
    d.getCell(r, 7).dataValidation = {
      type: 'decimal',
      operator: 'greaterThan',
      allowBlank: true,
      formulae: [0],
      showErrorMessage: true,
      error: say('QTY must be above 0'),
    }
    d.getCell(r, 9).dataValidation = {
      type: 'decimal',
      operator: 'greaterThanOrEqual',
      allowBlank: true,
      formulae: [0],
      showErrorMessage: true,
      error: say('Unit price must be 0 or more'),
    }
    d.getCell(r, 8).numFmt = '@'
    d.getCell(r, 4).alignment = { horizontal: 'right', readingOrder: 'rtl' }
    d.getCell(r, 7).numFmt = '#,##0.####'
    d.getCell(r, 9).numFmt = '#,##0.00##'
    d.getCell(r, 10).value = { formula: `IF(AND(ISNUMBER(G${r}),ISNUMBER(I${r})),ROUND(G${r}*I${r},2),"")` }
    d.getCell(r, 10).numFmt = '#,##0.00'
    d.getCell(r, 10).font = { color: { argb: 'FF475569' } }
  }
  const buf = await wb.xlsx.writeBuffer()
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

const text = (v: unknown) => cellText(v).trim()
const num = (v: unknown): number => {
  const t = text(v).replace(/,/g, '')
  return t === '' ? NaN : Number(t)
}
function dateOf(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10)
  const t = text(v)
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/) // day/month/year
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return ''
}

export interface ParsedOrder extends OrderIn {
  problems: string[]
  row: number
}

/** What is missing or wrong in a line. */
const wrongIn = (l: OrderLineIn) =>
  [
    (!Number.isInteger(l.line_no) || l.line_no < 1) && 'line number',
    !l.item_code && 'goods/service code',
    !l.description_ar && !l.description_en && 'description',
    !l.uom && 'UOM',
    !(l.qty > 0) && 'QTY above 0',
    !(l.unit_price >= 0) && 'unit price',
  ].filter(Boolean)

/** Reads a filled form. Columns are matched by their titles, so their order can change. */
export async function parseOrderWorkbook(
  file: File,
  kind: OrderKind,
): Promise<{ orders: ParsedOrder[]; problems: string[] }> {
  const ExcelJS = await loadExcel()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const find = (n: string) => wb.worksheets.find(w => w.name.trim().toLowerCase() === n)
  const h = find('header'),
    d = find('detail')
  const problems: string[] = []
  if (!h || !d)
    return {
      orders: [],
      problems: ['The file needs two tabs named Header and Detail. Download the form and fill that in.'],
    }

  const colMap = (ws: Worksheet, cols: { key: string; label: string }[]) => {
    const m: Record<string, number> = {}
    ws.getRow(1).eachCell((c, i) => {
      // forms downloaded before 23 Dec 2026 say "Partner Tax ID", "Item No", "Internal Item Code", "Total Item Price" ...
      const t = text(c.value)
        .replace(/\*/g, '')
        .trim()
        .toLowerCase()
        .replace(/^partner /, 'external organization ')
        .replace(/^item no$/, 'line no')
        .replace(/\bitem\b/, 'goods/service')
      const hit = cols.find(x => x.label.replace(/\*/g, '').trim().toLowerCase() === t)
      if (hit) m[hit.key] = i
    })
    return m
  }
  const hm = colMap(h, HEADER_COLS(kind)),
    dm = colMap(d, DETAIL_COLS(kind))
  for (const k of ['order_no', 'order_date', 'tax_id'])
    if (!hm[k])
      problems.push(
        `Header tab: the column "${HEADER_COLS(kind)
          .find(c => c.key === k)!
          .label.replace(' *', '')}" is missing`,
      )
  for (const k of ['order_no', 'line_no', 'item_code', 'uom', 'qty', 'unit_price'])
    if (!dm[k])
      problems.push(
        `Detail tab: the column "${DETAIL_COLS(kind)
          .find(c => c.key === k)!
          .label.replace(' *', '')}" is missing`,
      )
  if (problems.length) return { orders: [], problems }

  const orders: ParsedOrder[] = []
  const byNo = new Map<string, ParsedOrder>()
  h.eachRow((row, r) => {
    if (r === 1) return
    const g = (k: string) => (hm[k] ? row.getCell(hm[k]).value : null)
    const no = text(g('order_no'))
    if (!no && !text(g('tax_id'))) return
    const o: ParsedOrder = {
      row: r,
      problems: [],
      order_no: no,
      order_date: dateOf(g('order_date')),
      incoterm: text(g('incoterm')).toUpperCase(),
      currency: text(g('currency')).toUpperCase(),
      // a form made before these columns leaves the approval of an order as it is
      ...(hm.approved_on && {
        approved_on: dateOf(g('approved_on')),
        approved_by: text(g('approved_by')),
        approval_ref: text(g('approval_ref')),
      }),
      ready_on: readyOf(g('ready_on')),
      billing: billingIn(...BILL_KEYS.map(k => text(g(k)))),
      stakeholder: {
        tax_id: text(g('tax_id')),
        name: text(g('name')),
        country: (text(g('country')) || 'EG').toUpperCase(),
      },
      lines: [],
    }
    if (!no) o.problems.push(`Header row ${r}: order number is empty`)
    if (!o.order_date) o.problems.push('Order date is missing or not a date')
    if (!o.stakeholder!.tax_id) o.problems.push('External organization tax ID is empty')
    const key = no.toUpperCase()
    if (byNo.has(key)) o.problems.push(`Order number ${no} appears twice on the Header tab`)
    else byNo.set(key, o)
    orders.push(o)
  })
  d.eachRow((row, r) => {
    if (r === 1) return
    const g = (k: string) => (dm[k] ? row.getCell(dm[k]).value : null)
    const no = text(g('order_no'))
    const code = text(g('item_code'))
    if (!no && !code) return
    const o = byNo.get(no.toUpperCase())
    if (!o) {
      problems.push(`Detail row ${r}: order number "${no}" is not on the Header tab`)
      return
    }
    const l: OrderLineIn = {
      line_no: num(g('line_no')),
      item_code: code,
      description_ar: text(g('description_ar')),
      description_en: text(g('description_en')),
      uom: text(g('uom')).toUpperCase(),
      qty: num(g('qty')),
      hs_code: text(g('hs_code')),
      unit_price: num(g('unit_price')),
    }
    const bad = wrongIn(l)
    if (bad.length) o.problems.push(`Detail row ${r}: check ${bad.join(', ')}`)
    if (o.lines.some(x => x.line_no === l.line_no)) o.problems.push(`Line No ${l.line_no} is used twice`)
    o.lines.push(l)
  })
  for (const o of orders) if (!o.lines.length) o.problems.push('No goods & services on the Detail tab')
  return { orders, problems }
}

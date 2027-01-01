'use client'
/** Bulk upload in any format (sent to AI in parts) and CSV download for purchase and sales orders. */
import { csvBlob, csvCell } from '@/shared/lib/csv'
import type { Order } from './ordersShared'
import { BILLING, billingCells, billingIn } from './billing'
import type { OrderKind, ParsedOrder, OrderLineIn } from './ordersExcel'
import { cellText, loadExcel, type Workbook } from '@/shared/lib/excel'

export type Chunk = { text?: string; file?: string; mediaType?: string }
export type AiRow = {
  order_no?: string
  order_date?: string
  stakeholder_name?: string
  stakeholder_tax_id?: string
  stakeholder_country?: string
  billing_name?: string
  billing_tax_id?: string
  billing_country?: string
  incoterm?: string
  currency?: string
  line_no?: number
  item_code?: string
  description_ar?: string
  description_en?: string
  uom?: string
  qty?: number
  hs_code?: string
  unit_price?: number
}

const ROWS_PER_PART = 60
/** In a request a file grows by a third, and the server takes 4.5 MB */
const MAX_BINARY = 3 * 1024 * 1024

const oneLine = (v: unknown) => cellText(v).replace(/\s+/g, ' ').trim()
const toB64 = async (f: File) => {
  const bytes = new Uint8Array(await f.arrayBuffer())
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...Array.from(bytes.subarray(i, i + 0x8000)))
  return btoa(s)
}

/** Splits lines into parts, repeating the first lines (usually titles and column names) on every part. */
function splitLines(lines: string[], keep = 3): Chunk[] {
  const body = lines.filter(l => l.replace(/[\t,;| ]/g, '') !== '')
  if (body.length <= ROWS_PER_PART + keep) return body.length ? [{ text: body.join('\n') }] : []
  const head = body.slice(0, keep),
    rest = body.slice(keep),
    out: Chunk[] = []
  for (let i = 0; i < rest.length; i += ROWS_PER_PART)
    out.push({ text: [...head, '…', ...rest.slice(i, i + ROWS_PER_PART)].join('\n') })
  return out
}

function isOurForm(wb: Workbook) {
  const names = wb.worksheets.map(w => w.name.trim().toLowerCase())
  return names.includes('header') && names.includes('detail')
}

type Parts = { form?: boolean; chunks: Chunk[] }
async function excelParts(f: File): Promise<Parts> {
  const ExcelJS = await loadExcel()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await f.arrayBuffer())
  if (isOurForm(wb)) return { form: true, chunks: [] }
  const chunks: Chunk[] = []
  wb.eachSheet(ws => {
    const lines: string[] = []
    ws.eachRow({ includeEmpty: false }, row => {
      const cells: string[] = []
      row.eachCell({ includeEmpty: true }, (c, i) => {
        cells[i - 1] = oneLine(c.value)
      })
      lines.push(cells.map(x => x || '').join('\t'))
    })
    for (const c of splitLines(lines)) chunks.push({ text: `Sheet: ${ws.name}\n${c.text}` })
  })
  return { chunks }
}
async function wordParts(f: File): Promise<Parts> {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(await f.arrayBuffer())
  const xml = await zip.file('word/document.xml')?.async('string')
  if (!xml) throw new Error('This Word file has no readable text')
  const text = xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<\/w:tc>/g, '\t')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&') // the last one: "&amp;lt;" is the text "&lt;"
  return { chunks: splitLines(text.split('\n'), 6) }
}
async function textParts(f: File): Promise<Parts> {
  return { chunks: splitLines((await f.text()).split(/\r?\n/)) }
}
/** JSON and XML stay in one part while they are small enough to be read whole */
async function dataParts(f: File): Promise<Parts> {
  const t = await f.text()
  return { chunks: t.length < 100000 ? [{ text: t }] : splitLines(t.split(/\r?\n/), 1) }
}
const pictureParts =
  (mediaType: string) =>
  async (f: File): Promise<Parts> => {
    if (f.size > MAX_BINARY) throw new Error('PDFs and pictures can be up to 3 MB. Split the file or save it smaller.')
    return { chunks: [{ file: await toB64(f), mediaType }] }
  }

/** How each kind of file is read, by the end of its name */
const READERS = new Map<string, (f: File) => Promise<Parts>>([
  ...['xlsx', 'xlsm'].map(e => [e, excelParts] as const),
  ...['csv', 'tsv', 'txt', 'md', 'html', 'htm'].map(e => [e, textParts] as const),
  ...['json', 'xml'].map(e => [e, dataParts] as const),
  ['docx', wordParts],
  ['pdf', pictureParts('application/pdf')],
  ...['jpg', 'jpeg'].map(e => [e, pictureParts('image/jpeg')] as const),
  ...['png', 'webp', 'gif'].map(e => [e, pictureParts(`image/${e}`)] as const),
])

/** Reads any supported file into parts the AI can read. Returns form=true when it is the portal's own form. */
export async function fileToChunks(f: File): Promise<Parts> {
  const ext = /\.([^.]*)$/.exec(f.name.toLowerCase())?.[1] ?? ''
  const read = READERS.get(ext)
  if (read) return read(f)
  if (ext === 'xls' || ext === 'doc')
    throw new Error(`Old .${ext} files cannot be read. Open it and save it as .${ext}x, or as CSV or PDF.`)
  throw new Error('This file type is not supported. Use Excel (.xlsx), CSV, text, Word (.docx), PDF or a picture.')
}

const words = (v: unknown) => String(v || '').trim()
const code = (v: unknown, letters?: number) => words(v).toUpperCase().slice(0, letters)
const day = (v: unknown) => String(v || '').slice(0, 10)

/** The order a row belongs to, without its lines. */
const orderOf = (r: AiRow, row: number): ParsedOrder => ({
  row,
  problems: [],
  order_no: words(r.order_no),
  order_date: day(r.order_date),
  incoterm: code(r.incoterm),
  currency: code(r.currency, 3),
  stakeholder: {
    tax_id: words(r.stakeholder_tax_id),
    name: words(r.stakeholder_name),
    country: code(r.stakeholder_country, 2) || 'EG',
  },
  billing: billingIn(words(r.billing_tax_id), words(r.billing_name), words(r.billing_country)),
  lines: [],
})
const lineOf = (r: AiRow): OrderLineIn => ({
  line_no: Number(r.line_no) || 0,
  item_code: words(r.item_code),
  description_ar: words(r.description_ar),
  description_en: words(r.description_en),
  uom: code(r.uom),
  qty: Number(r.qty),
  hs_code: words(r.hs_code),
  unit_price: Number(r.unit_price),
})
/** The same line seen twice, as in parts of a file that overlap. */
const isSame = (a: OrderLineIn, b: OrderLineIn) =>
  a.item_code === b.item_code &&
  a.qty === b.qty &&
  a.unit_price === b.unit_price &&
  (a.line_no === b.line_no || !b.line_no)

/** Numbers the items 1, 2, 3 when the source had no numbers or repeated them. */
export function numberLines(o: ParsedOrder) {
  const nums = o.lines.map(l => l.line_no)
  if (nums.some(x => !x) || new Set(nums).size !== nums.length)
    o.lines.forEach((l, i) => {
      l.line_no = i + 1
    })
  o.lines.sort((a, b) => a.line_no - b.line_no)
}

/** Groups AI rows into orders. The same order number for the same external organization becomes one order. */
export function rowsToOrders(rows: AiRow[]): ParsedOrder[] {
  const map = new Map<string, ParsedOrder>()
  for (const r of rows) {
    const seen = orderOf(r, map.size + 1)
    const party = words(r.stakeholder_tax_id) || words(r.stakeholder_name)
    const key = `${seen.order_no}|${party}`.toUpperCase()
    const o = map.get(key) ?? seen
    map.set(key, o)
    // a later row may say what the first one left out
    o.order_date ||= seen.order_date
    o.incoterm ||= seen.incoterm
    o.currency ||= seen.currency
    o.billing ||= seen.billing
    const line = lineOf(r)
    if (!o.lines.some(l => isSame(l, line))) o.lines.push(line)
  }
  const orders = Array.from(map.values())
  orders.forEach(numberLines)
  return orders
}

/** Flat CSV: one row per item with its order's header values. Opens in Excel. */
export function ordersToCsv(
  kind: OrderKind,
  orders: {
    order_no: string
    order_date: string
    incoterm: string
    currency: string
    status?: string
    approved_on?: string
    approved_by?: string
    approval_ref?: string
    ready_on?: string
    stakeholder_tax: string
    stakeholder_name: string
    stakeholder_country: string
    billing?: Order['billing']
    lines: (OrderLineIn & { total_price?: number; line_key?: string })[]
  }[],
) {
  const head = [
    kind === 'PO' ? 'Purchase Order Number' : 'Sales Order Number',
    'Order Date',
    'External Organization Tax ID',
    'External Organization Name',
    'External Organization Country',
    'Incoterm',
    'Currency',
    'Status',
    'Line no',
    'Internal goods/service code',
    'Goods/Service Description (Arabic)',
    'Goods/Service Description (English)',
    'Goods/Service UOM',
    'Goods/Service QTY',
    'Goods/Service HS Code',
    'Goods/Service Unit Price',
    'Total Goods/Service Price',
    'Unique Key',
    'Approved On',
    'Approved By',
    'Approval Number',
    'Ready On',
    ...['Tax ID', 'Name', 'Country'].map(x => `${BILLING[kind].column} ${x}`),
  ]
  const rows = orders.flatMap(o =>
    o.lines.map(l =>
      [
        o.order_no,
        o.order_date,
        o.stakeholder_tax,
        o.stakeholder_name,
        o.stakeholder_country,
        o.incoterm,
        o.currency,
        o.status || '',
        l.line_no,
        l.item_code,
        l.description_ar,
        l.description_en,
        l.uom,
        l.qty,
        l.hs_code,
        l.unit_price,
        l.total_price ?? Math.round(l.qty * l.unit_price * 100) / 100,
        l.line_key || '',
        o.approved_on || '',
        o.approved_by || '',
        o.approval_ref || '',
        o.ready_on || '',
        ...billingCells(o.billing),
      ]
        .map(csvCell)
        .join(','),
    ),
  )
  return csvBlob([head.map(csvCell).join(','), ...rows].join('\r\n'))
}

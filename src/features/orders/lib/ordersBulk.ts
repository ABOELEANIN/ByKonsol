'use client'
/** Bulk upload in any format (sent to AI in parts) and CSV download for purchase and sales orders. */
import type { OrderKind, ParsedOrder, OrderLineIn } from './ordersExcel'
import { loadExcel, richText, type Workbook } from '@/shared/lib/excel'

export type Chunk = { text?: string; file?: string; mediaType?: string }
export type AiRow = {
  order_no?: string
  order_date?: string
  stakeholder_name?: string
  stakeholder_tax_id?: string
  stakeholder_country?: string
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
const MAX_BINARY = 3.5 * 1024 * 1024

const cellText = (v: unknown): string => {
  if (v == null) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object') {
    if ('result' in v) return cellText(v.result)
    if ('text' in v) return String(v.text)
    if ('richText' in v) return richText(v.richText)
    if ('error' in v) return ''
  }
  return String(v).replace(/\s+/g, ' ').trim()
}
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

/** Reads any supported file into parts the AI can read. Returns form=true when it is the portal's own form. */
export async function fileToChunks(f: File): Promise<{ form?: boolean; chunks: Chunk[] }> {
  const name = f.name.toLowerCase()
  const ext = name.split('.').pop() || ''
  if (ext === 'xlsx' || ext === 'xlsm') {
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
          cells[i - 1] = cellText(c.value)
        })
        lines.push(cells.map(x => x || '').join('\t'))
      })
      for (const c of splitLines(lines)) chunks.push({ text: `Sheet: ${ws.name}\n${c.text}` })
    })
    return { chunks }
  }
  if (['csv', 'tsv', 'txt', 'json', 'xml', 'md', 'html', 'htm'].includes(ext)) {
    const t = await f.text()
    if (ext === 'json' || ext === 'xml')
      return { chunks: t.length < 100000 ? [{ text: t }] : splitLines(t.split(/\r?\n/), 1) }
    return { chunks: splitLines(t.split(/\r?\n/)) }
  }
  if (ext === 'docx') {
    const JSZip = (await import('jszip')).default
    const zip = await JSZip.loadAsync(await f.arrayBuffer())
    const xml = await zip.file('word/document.xml')?.async('string')
    if (!xml) throw new Error('This Word file has no readable text')
    const text = xml
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<\/w:tc>/g, '\t')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
    return { chunks: splitLines(text.split('\n'), 6) }
  }
  if (ext === 'pdf' || /\.(png|jpe?g|webp|gif)$/.test(name)) {
    if (f.size > MAX_BINARY)
      throw new Error('PDFs and pictures can be up to 3.5 MB. Split the file or save it smaller.')
    const mediaType =
      ext === 'pdf' ? 'application/pdf' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`
    return { chunks: [{ file: await toB64(f), mediaType }] }
  }
  if (ext === 'xls' || ext === 'doc')
    throw new Error(`Old .${ext} files cannot be read. Open it and save it as .${ext}x, or as CSV or PDF.`)
  throw new Error('This file type is not supported. Use Excel (.xlsx), CSV, text, Word (.docx), PDF or a picture.')
}

/** Groups AI rows into orders. The same order number for the same external organization becomes one order. */
export function rowsToOrders(rows: AiRow[]): ParsedOrder[] {
  const map = new Map<string, ParsedOrder>()
  let n = 0
  for (const r of rows) {
    const no = String(r.order_no || '').trim()
    const tax = String(r.stakeholder_tax_id || '').trim()
    const party = String(r.stakeholder_name || '').trim()
    const key = `${no.toUpperCase()}|${(tax || party).toUpperCase()}`
    let o = map.get(key)
    if (!o) {
      o = {
        row: ++n,
        problems: [],
        order_no: no,
        order_date: String(r.order_date || '').slice(0, 10),
        incoterm: String(r.incoterm || '')
          .toUpperCase()
          .trim(),
        currency: String(r.currency || '')
          .toUpperCase()
          .trim()
          .slice(0, 3),
        stakeholder: {
          tax_id: tax,
          name: party,
          country:
            String(r.stakeholder_country || 'EG')
              .toUpperCase()
              .slice(0, 2) || 'EG',
        },
        lines: [],
      }
      map.set(key, o)
    }
    if (!o.order_date && r.order_date) o.order_date = String(r.order_date).slice(0, 10)
    if (!o.incoterm && r.incoterm) o.incoterm = String(r.incoterm).toUpperCase()
    if (!o.currency && r.currency) o.currency = String(r.currency).toUpperCase().slice(0, 3)
    const line: OrderLineIn = {
      line_no: Number(r.line_no) || 0,
      item_code: String(r.item_code || '').trim(),
      description_ar: String(r.description_ar || '').trim(),
      description_en: String(r.description_en || '').trim(),
      uom: String(r.uom || '')
        .toUpperCase()
        .trim(),
      qty: Number(r.qty),
      hs_code: String(r.hs_code || '').trim(),
      unit_price: Number(r.unit_price),
    }
    // The same line seen twice (overlapping parts) is kept once
    if (
      !o.lines.some(
        l =>
          l.item_code === line.item_code &&
          l.qty === line.qty &&
          l.unit_price === line.unit_price &&
          (l.line_no === line.line_no || !line.line_no),
      )
    )
      o.lines.push(line)
  }
  for (const o of Array.from(map.values())) {
    // Number the items 1, 2, 3 when the source had no numbers or repeated them
    const nums = o.lines.map(l => l.line_no)
    if (nums.some(x => !x) || new Set(nums).size !== nums.length)
      o.lines.forEach((l, i) => {
        l.line_no = i + 1
      })
    o.lines.sort((a, b) => a.line_no - b.line_no)
  }
  return Array.from(map.values())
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
    stakeholder_tax: string
    stakeholder_name: string
    stakeholder_country: string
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
  ]
  const q = (v: unknown) => {
    const s = v == null ? '' : String(v)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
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
      ]
        .map(q)
        .join(','),
    ),
  )
  // The byte-order mark makes Excel read Arabic correctly
  return new Blob(['﻿' + [head.map(q).join(','), ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' })
}

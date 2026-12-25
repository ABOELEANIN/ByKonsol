// Orders from files (R-001): the Excel form written and read back, any other file split for reading, and the CSV download.
import { describe, expect, it } from 'vitest'
import { applyMapping, distinctUoms, signatureOf, suggestUom } from '@/features/orders/lib/ordersMapping'
import { parseCsv } from '@/shared/lib/sheet'
import { buildOrderWorkbook, parseOrderWorkbook } from '@/features/orders/lib/ordersExcel'
import { fileToChunks, ordersToCsv, rowsToOrders } from '@/features/orders/lib/ordersBulk'

const line = (n: number, more = {}) => ({
  line_no: n,
  item_code: `IT-${n}`,
  description_ar: 'دقيق',
  description_en: 'Flour, "fine"',
  uom: 'KG',
  qty: 2.5,
  hs_code: '110100',
  unit_price: 0.4,
  ...more,
})
const order = (no: string, lines = [line(1)], more = {}) => ({
  order_no: no,
  order_date: '2026-12-01',
  incoterm: 'FOB',
  currency: 'USD',
  stakeholder_tax: '100-200-300',
  stakeholder_name: 'Delta Mills',
  stakeholder_country: 'EG',
  lines,
  ...more,
})
const form = async (orders: ReturnType<typeof order>[]) =>
  new File([await buildOrderWorkbook('PO', ['FOB', 'DAP'], ['KG', 'PCS'], orders)], 'orders.xlsx')

describe('the Excel form', () => {
  it('comes back the same as it went out', async () => {
    const { orders, problems } = await parseOrderWorkbook(await form([order('PO-1', [line(1), line(2)])]), 'PO')
    expect(problems).toEqual([])
    expect(orders).toHaveLength(1)
    expect(orders[0]).toMatchObject({
      order_no: 'PO-1',
      order_date: '2026-12-01',
      incoterm: 'FOB',
      currency: 'USD',
      problems: [],
    })
    expect(orders[0].stakeholder).toMatchObject({ tax_id: '100-200-300', name: 'Delta Mills', country: 'EG' })
    expect(orders[0].lines).toEqual([line(1), line(2)])
  })
  it('names what is wrong, order by order', async () => {
    const { orders } = await parseOrderWorkbook(
      await form([
        order('PO-1', [line(1, { qty: 0, uom: '' }), line(1)]),
        order('PO-1'),
        order('PO-3', [], { order_date: '', stakeholder_tax: '' }),
      ]),
      'PO',
    )
    expect(orders[0].problems.join('; ')).toMatch(/UOM, QTY above 0/)
    expect(orders[0].problems.join('; ')).toMatch(/Line No 1 is used twice/)
    expect(orders[1].problems.join('; ')).toMatch(/appears twice on the Header tab/)
    expect(orders[2].problems.join('; ')).toMatch(
      /not a date; External organization tax ID is empty; No goods & services/,
    )
  })
  it('still reads a form downloaded when the titles said "Partner" and "Item"', async () => {
    const ExcelJS: any = await import('exceljs/dist/exceljs.min.js')
    const wb = new (ExcelJS.default || ExcelJS).Workbook()
    await wb.xlsx.load(await (await form([order('PO-1', [line(1)])])).arrayBuffer())
    const titles = wb.getWorksheet('Header').getRow(1)
    titles.eachCell((c: any) => (c.value = String(c.value).replace('External Organization', 'Partner')))
    expect(titles.values).toContain('Partner Tax ID *')
    const detail = wb.getWorksheet('Detail').getRow(1)
    detail.eachCell((c: any) => {
      c.value = String(c.value)
        .replace('Line no', 'Item No')
        .replace(/goods\/service/i, 'Item')
    })
    expect(detail.values).toContain('Item Unit Price *')
    const old = new File([await wb.xlsx.writeBuffer()], 'old.xlsx')
    const { orders, problems } = await parseOrderWorkbook(old, 'PO')
    expect(problems).toEqual([])
    expect(orders[0].stakeholder).toMatchObject({ tax_id: '100-200-300', name: 'Delta Mills', country: 'EG' })
    expect(orders[0].lines).toEqual([line(1)])
  })
  it('refuses the form of the other order type and a file without the two tabs', async () => {
    const po = await form([order('PO-1')])
    expect((await parseOrderWorkbook(po, 'SO')).problems.join()).toMatch(/"Sales Order Number" is missing/)
    const ExcelJS: any = await import('exceljs/dist/exceljs.min.js')
    const wb = new (ExcelJS.default || ExcelJS).Workbook()
    wb.addWorksheet('Report').addRow(['No', 'Item'])
    const other = new File([await wb.xlsx.writeBuffer()], 'report.xlsx')
    expect((await parseOrderWorkbook(other, 'PO')).problems.join()).toMatch(/two tabs/)
    expect((await fileToChunks(other)).chunks[0].text).toBe('Sheet: Report\nNo\tItem')
    expect((await fileToChunks(po)).form).toBe(true)
  })
})

describe('other files', () => {
  it('splits a long list and repeats the titles on every part', async () => {
    const rows = ['Title', 'no,item', '--,--', ...Array.from({ length: 130 }, (_, i) => `PO,${i}`)]
    const { chunks } = await fileToChunks(new File([rows.join('\n')], 'a.csv'))
    expect(chunks).toHaveLength(3)
    expect(chunks.every(c => c.text!.startsWith('Title\nno,item'))).toBe(true)
    expect(chunks.flatMap(c => c.text!.match(/^PO,\d+$/gm))).toHaveLength(130)
  })
  it('refuses old, unknown and too large files with a reason', async () => {
    await expect(fileToChunks(new File(['x'], 'a.xls'))).rejects.toThrow(/save it as .xlsx/)
    await expect(fileToChunks(new File(['x'], 'a.exe'))).rejects.toThrow(/not supported/)
    await expect(fileToChunks(new File([new Uint8Array(3.6 * 1024 * 1024)], 'a.pdf'))).rejects.toThrow(/3.5 MB/)
  })
})

describe('rows become orders', () => {
  it('groups by order number and partner, and keeps an overlapping line once', () => {
    const r = {
      order_no: 'po-1',
      stakeholder_tax_id: '1',
      order_date: '2026-12-01',
      item_code: 'A',
      uom: 'kg',
      qty: 1,
      unit_price: 2,
    }
    const orders = rowsToOrders([
      r,
      { ...r, order_no: 'PO-1' },
      { ...r, item_code: 'B' },
      { ...r, stakeholder_tax_id: '2' },
    ])
    expect(orders.map(o => o.lines.map(l => `${l.line_no}${l.item_code}${l.uom}`))).toEqual([
      ['1AKG', '2BKG'],
      ['1AKG'],
    ])
  })
  it('applies a saved mapping: units, dates, a price from the total, duplicates and rows without a number', () => {
    const rows = parseCsv(
      'No,Date,Party,Item,Text,Unit,Qty,Total\n' +
        'PO-1,01/12/2026,Delta,A,Flour,Kilo,10,25\nPO-1,01/12/2026,Delta,A,Flour,Kilo,10,25\n,,,B,x,Kilo,1,1\nPO-2,46357,Delta,B,دقيق,Kilo,1,3',
    )
    const map = {
      fields: {
        order_no: { col: 0 },
        order_date: { col: 1 },
        stakeholder_name: { col: 2 },
        item_code: { col: 3 },
        description: { col: 4 },
        uom: { col: 5 },
        qty: { col: 6 },
        total_price: { col: 7 },
        currency: { fixed: 'egp' },
      },
      uom: { KILO: 'KG' },
      skipNoItemCode: true,
      headerRow: true,
    }
    const { orders, stats } = applyMapping(rows, map)
    expect(stats).toEqual({ rows: 4, noOrder: 1, noItem: 0, duplicates: 1, lines: 2 })
    expect(orders[0]).toMatchObject({ order_date: '2026-12-01', currency: 'EGP' })
    expect(orders[0].lines[0]).toMatchObject({ uom: 'KG', unit_price: 2.5, description_en: 'Flour' })
    expect(orders[1].order_date).toBe('2026-12-01')
    expect(orders[1].lines[0].description_ar).toBe('دقيق')
    expect(distinctUoms(rows, map)).toEqual([{ value: 'KILO', count: 4 }])
    expect(suggestUom('KG', ['KG', 'PCS'])).toBe('KG')
    expect(signatureOf(rows, true)).toBe(signatureOf(rows, true))
  })
})

describe('the CSV download', () => {
  it('keeps commas, quotes and Arabic, and can be read back', async () => {
    const csv = await ordersToCsv('PO', [order('PO-1')]).text()
    const [head, row] = parseCsv(csv)
    expect(head[0]).toBe('Purchase Order Number')
    expect(row[head.indexOf('Goods/Service Description (English)')]).toBe('Flour, "fine"')
    expect(row[head.indexOf('Goods/Service Description (Arabic)')]).toBe('دقيق')
    expect(row[head.indexOf('Total Goods/Service Price')]).toBe('1')
  })
})

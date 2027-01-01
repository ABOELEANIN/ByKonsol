// The Excel form for orders: what the empty form asks for, and what the reader makes of every cell.
import { describe, expect, it, vi } from 'vitest'
import { buildOrderWorkbook, KIND_LABEL, parseOrderWorkbook } from '@/features/orders/lib/ordersExcel'
import { saveBlob } from '@/shared/lib/download'
import type { OrderKind } from '@/features/orders/lib/ordersExcel'

type Cell = string | number | Date | null | object
const excel = async (): Promise<any> => {
  const m: any = await import('exceljs/dist/exceljs.min.js')
  return m.default || m
}
const open = async (blob: Blob) => {
  const wb = new (await excel()).Workbook()
  await wb.xlsx.load(await blob.arrayBuffer())
  return wb
}
const HEAD = [
  'Purchase Order Number *',
  'Purchase Order Date *',
  'External Organization Tax ID *',
  'External Organization Name',
  'External Organization Country',
  'Incoterm',
  'Currency',
  'Approved On',
  'Approved By',
  'Approval Number',
  'Ready On',
  'Billed By Tax ID',
  'Billed By Name',
  'Billed By Country',
]
const DETAIL = [
  'Purchase Order Number *',
  'Line no *',
  'Internal goods/service code *',
  'Goods/Service Description (Arabic)',
  'Goods/Service Description (English)',
  'Goods/Service UOM *',
  'Goods/Service QTY *',
  'Goods/Service HS Code',
  'Goods/Service Unit Price *',
  'Total Goods/Service Price',
]
const file = async (head: Cell[][], detail: Cell[][], tabs = ['Header', 'Detail']) => {
  const wb = new (await excel()).Workbook()
  head.forEach(r => (wb.getWorksheet(tabs[0]) || wb.addWorksheet(tabs[0])).addRow(r))
  detail.forEach(r => (wb.getWorksheet(tabs[1]) || wb.addWorksheet(tabs[1])).addRow(r))
  return new File([await wb.xlsx.writeBuffer()], 'a.xlsx')
}
const H = ['PO-1', '2026-12-01', '100', 'Acme', 'eg', 'fob', 'usd', '2026-12-02', ' Mona ', 'ERP-7', '2027-01-04']
const D = ['PO-1', 1, 'X1', 'دقيق', 'Flour', 'kg', 2, '1101', 3]
const read = async (heads: Cell[][], details: Cell[][]) =>
  parseOrderWorkbook(await file([HEAD, ...heads], [DETAIL, ...details]), 'PO')
const change = (row: Cell[], over: Record<number, Cell>) => row.map((v, i) => (i in over ? over[i] : v))

describe('the empty form', () => {
  it.each([
    ['PO', 'Purchase'],
    ['SO', 'Sales'],
  ] as [OrderKind, string][])('%s has two tabs with these titles', async (kind, word) => {
    const wb = await open(await buildOrderWorkbook(kind, ['FOB'], ['KG']))
    const titles = (t: string) => (wb.getWorksheet(t).getRow(1).values as string[]).slice(1)
    expect(wb.worksheets.map((w: any) => w.name)).toEqual(['Header', 'Detail'])
    expect(titles('Header')).toEqual(
      HEAD.map(t => t.replace('Purchase', word).replace('Billed By', word === 'Sales' ? 'Bill To' : 'Billed By')),
    )
    expect(titles('Detail')).toEqual(DETAIL.map(t => t.replace('Purchase', word)))
    expect(KIND_LABEL[kind].no).toBe(`${word} Order Number`)
    expect(KIND_LABEL[kind].file).toBe(`${word === 'Sales' ? 'Sales' : 'Purchase'}_Orders`)
  })
  it('explains its columns and keeps the titles in sight', async () => {
    const blob = await buildOrderWorkbook('PO', ['FOB'], ['KG'])
    const wb = await open(blob)
    const note = (t: string, c: string) => {
      const n = wb.getWorksheet(t).getCell(c).note
      return typeof n === 'string' ? n : (n?.texts || []).map((x: any) => x.text).join('')
    }
    expect('ABCDEFGHIJ'.split('').map(c => note('Header', `${c}1`))).toEqual([
      'Your order number. Detail rows use the same number.',
      'A date, for example 2026-12-01.',
      'The tax ID of the external organization. An unknown tax ID asks the Logistics Manager to approve a new external organization.',
      'Needed only for a new external organization.',
      'Two letters, for example EG, CN, TR. Empty means EG.',
      'Optional. Pick from the list.',
      'Optional, for example USD, EUR, EGP.',
      'The day the order was approved in your ERP. Empty: the day of the upload.',
      'Who approved it there. Empty: the person who uploads the file.',
      'The number of the approval in your ERP.',
    ])
    expect('ABDFJ'.split('').map(c => note('Detail', `${c}1`))).toEqual([
      'Must match an order number on the Header tab.',
      '1, 2, 3 … within each order.',
      'Arabic or English description is required.',
      'Pick from the list.',
      'Calculated: QTY × Unit Price.',
    ])
    expect(note('Detail', 'C1')).toBe('')
    for (const t of ['Header', 'Detail'])
      expect(wb.getWorksheet(t).views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })
    const cell = wb.getWorksheet('Header').getCell('A1')
    expect(cell.font).toMatchObject({ bold: true, color: { argb: 'FFFFFFFF' } })
    expect(cell.fill).toMatchObject({ type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } })
    expect(cell.alignment).toMatchObject({ vertical: 'middle', wrapText: true })
    expect(wb.getWorksheet('Detail').getCell('A1').fill.fgColor.argb).toBe('FF0F766E')
    expect([wb.creator, blob.type]).toEqual([
      'MyLogistics',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ])
  })
  it('stops wrong values while people type, to the last row', async () => {
    const wb = await open(await buildOrderWorkbook('PO', ['FOB', 'DAP'], ['KG', 'PCS']))
    const [h, d] = [wb.getWorksheet('Header'), wb.getWorksheet('Detail')]
    for (const r of [2, 200]) {
      expect(h.getCell(r, 2).dataValidation).toMatchObject({
        type: 'date',
        operator: 'greaterThan',
        allowBlank: true,
        showErrorMessage: true,
        errorTitle: 'Date',
        error: 'Type a date, for example 2026-12-01',
      })
      expect(h.getCell(r, 6).dataValidation).toMatchObject({
        type: 'list',
        allowBlank: true,
        formulae: ['"FOB,DAP"'],
        showErrorMessage: true,
        errorTitle: 'Incoterm',
        error: 'Pick an Incoterm from the list',
      })
      expect([h.getCell(r, 2).numFmt, h.getCell(r, 3).numFmt]).toEqual(['yyyy-mm-dd', '@'])
    }
    for (const r of [2, 1000]) {
      expect(d.getCell(r, 6).dataValidation).toMatchObject({
        type: 'list',
        allowBlank: true,
        formulae: ['"KG,PCS"'],
        showErrorMessage: true,
        errorTitle: 'UOM',
        error: 'Pick a UOM from the list',
      })
      expect(d.getCell(r, 2).dataValidation).toMatchObject({
        type: 'whole',
        operator: 'greaterThan',
        allowBlank: true,
        formulae: [0],
        showErrorMessage: true,
        error: 'Line No is a whole number from 1',
      })
      expect(d.getCell(r, 7).dataValidation).toMatchObject({
        type: 'decimal',
        operator: 'greaterThan',
        allowBlank: true,
        formulae: [0],
        showErrorMessage: true,
        error: 'QTY must be above 0',
      })
      expect(d.getCell(r, 9).dataValidation).toMatchObject({
        type: 'decimal',
        operator: 'greaterThanOrEqual',
        allowBlank: true,
        formulae: [0],
        showErrorMessage: true,
        error: 'Unit price must be 0 or more',
      })
      expect([7, 8, 9, 10].map(c => d.getCell(r, c).numFmt)).toEqual(['#,##0.####', '@', '#,##0.00##', '#,##0.00'])
      expect(d.getCell(r, 4).alignment).toMatchObject({ horizontal: 'right', readingOrder: 'rtl' })
      expect(d.getCell(r, 10).formula).toBe(`IF(AND(ISNUMBER(G${r}),ISNUMBER(I${r})),ROUND(G${r}*I${r},2),"")`)
    }
    expect([h.getCell(201, 2).dataValidation, d.getCell(1001, 2).dataValidation]).toEqual([undefined, undefined])
  })
  it('offers no list when there is none, or when Excel could not hold it', async () => {
    const none = await open(await buildOrderWorkbook('PO', [], []))
    expect(none.getWorksheet('Header').getCell('F2').dataValidation).toBeUndefined()
    expect(none.getWorksheet('Detail').getCell('F2').dataValidation).toBeUndefined()
    const at = async (n: number) =>
      (await open(await buildOrderWorkbook('PO', [], ['X'.repeat(n)]))).getWorksheet('Detail').getCell('F2')
        .dataValidation
    expect(await at(252)).toBeDefined()
    expect(await at(253)).toBeUndefined()
  })
})

describe('reading the form', () => {
  it('reads an order, with capitals where codes need them', async () => {
    expect(await read([H], [D])).toEqual({
      problems: [],
      orders: [
        {
          row: 2,
          problems: [],
          order_no: 'PO-1',
          order_date: '2026-12-01',
          incoterm: 'FOB',
          currency: 'USD',
          ...{ approved_on: '2026-12-02', approved_by: 'Mona', approval_ref: 'ERP-7', ready_on: '2027-01-04' },
          stakeholder: { tax_id: '100', name: 'Acme', country: 'EG' },
          lines: [
            {
              line_no: 1,
              item_code: 'X1',
              description_ar: 'دقيق',
              description_en: 'Flour',
              uom: 'KG',
              qty: 2,
              hs_code: '1101',
              unit_price: 3,
            },
          ],
        },
      ],
    })
  })
  it('finds columns by title, wherever they stand, and does not need the optional ones', async () => {
    const f = await file([['Remark', ' external organization tax id', 'PURCHASE ORDER DATE', 'Purchase Order Number'], ['x', '100', '2026-12-01', 'PO-1']],
      [['Goods/Service Unit Price', 'Goods/Service QTY', 'Goods/Service UOM', 'Internal Item Code', 'Item No', 'Purchase Order Number', 'Item Description (English)'], [3, 2, 'KG', 'X1', 1, 'po-1', 'Flour']], [' HEADER', 'detail ']) // prettier-ignore
    const { orders, problems } = await parseOrderWorkbook(f, 'PO')
    expect(problems).toEqual([])
    // an older form has no columns for the approval: what the order has stays
    expect(orders[0]).not.toHaveProperty('approved_on')
    expect(orders[0]!.ready_on).toBeUndefined()
    expect(orders[0]).toMatchObject({
      problems: [],
      order_no: 'PO-1',
      incoterm: '',
      currency: '',
      stakeholder: { tax_id: '100', name: '', country: 'EG' },
    })
    expect(orders[0].lines).toEqual([
      {
        line_no: 1,
        item_code: 'X1',
        description_ar: '',
        description_en: 'Flour',
        uom: 'KG',
        qty: 2,
        hs_code: '',
        unit_price: 3,
      },
    ])
  })
  it('names every column that is missing', async () => {
    expect((await parseOrderWorkbook(await file([['x']], [['x']]), 'PO')).problems).toEqual([
      'Header tab: the column "Purchase Order Number" is missing',
      'Header tab: the column "Purchase Order Date" is missing',
      'Header tab: the column "External Organization Tax ID" is missing',
      'Detail tab: the column "Purchase Order Number" is missing',
      'Detail tab: the column "Line no" is missing',
      'Detail tab: the column "Internal goods/service code" is missing',
      'Detail tab: the column "Goods/Service UOM" is missing',
      'Detail tab: the column "Goods/Service QTY" is missing',
      'Detail tab: the column "Goods/Service Unit Price" is missing',
    ])
  })
  it.each([[['Header', 'Other']], [['Other', 'Detail']]])('needs both tabs, not %j', async tabs => {
    expect(await parseOrderWorkbook(await file([HEAD], [DETAIL], tabs), 'PO')).toEqual({
      orders: [],
      problems: ['The file needs two tabs named Header and Detail. Download the form and fill that in.'],
    })
  })
  it.each([
    [new Date('2026-12-01T00:00:00Z'), '2026-12-01'],
    [46357, '2026-12-01'],
    ['2026/1/5', '2026-01-05'],
    ['5.1.2026', '2026-01-05'],
    ['31-12-2026', '2026-12-31'],
    [{ formula: 'A1', result: '2026-12-01' }, '2026-12-01'],
    [{ richText: [{ text: '2026-' }, { text: '12-01' }] }, '2026-12-01'],
    ['on 2026-12-01', ''],
    ['x 5.1.2026', ''],
  ] as [Cell, string][])('date %j is %s', async (cell, iso) => {
    const [o] = (await read([change(H, { 1: cell })], [D])).orders
    expect(o.order_date).toBe(iso)
    expect(o.problems).toEqual(iso ? [] : ['Order date is missing or not a date'])
  })
  it('says what is wrong in the header', async () => {
    const { orders } = await read(
      [change(H, { 0: '' }), change(H, { 2: '' }), change(H, { 0: 'po-1' }), ['', '', '', 'only a name']],
      [D],
    )
    expect(orders.map(o => o.problems)).toEqual([
      ['Header row 2: order number is empty', 'No goods & services on the Detail tab'],
      ['External organization tax ID is empty'],
      ['Order number po-1 appears twice on the Header tab', 'No goods & services on the Detail tab'],
    ])
  })
  it.each([
    [{ 1: 0 }, 'line number'],
    [{ 1: 1.5 }, 'line number'],
    [{ 1: 'one' }, 'line number'],
    [{ 2: '' }, 'goods/service code'],
    [{ 3: '', 4: '' }, 'description'],
    [{ 5: '' }, 'UOM'],
    [{ 6: 0 }, 'QTY above 0'],
    [{ 6: '' }, 'QTY above 0'],
    [{ 8: -1 }, 'unit price'],
    [{ 8: '' }, 'unit price'],
    [
      { 1: '', 2: '', 3: '', 4: '', 5: '', 6: '', 8: '' },
      'line number, goods/service code, description, UOM, QTY above 0, unit price',
    ],
  ] as [Record<number, Cell>, string][])('line with %j: check %s', async (over, bad) => {
    expect((await read([H], [change(D, over)])).orders[0].problems).toEqual([`Detail row 2: check ${bad}`])
  })
  it.each([[{ 3: '' }], [{ 4: '' }], [{ 8: 0 }], [{ 6: '1,000.5' }], [{ 7: '' }]] as [Record<number, Cell>][])(
    'line with %j is fine',
    async over => {
      expect((await read([H], [change(D, over)])).orders[0].problems).toEqual([])
    },
  )
  it('tells a line without its order, and a number used twice', async () => {
    const { orders, problems } = await read(
      [H],
      [D, change(D, { 0: 'PO-9' }), ['', 5], D, change(D, { 1: 2 }), change(D, { 0: '' })],
    )
    expect(problems).toEqual([
      'Detail row 3: order number "PO-9" is not on the Header tab',
      'Detail row 7: order number "" is not on the Header tab',
    ])
    expect(orders[0].problems).toEqual(['Line No 1 is used twice'])
    expect(orders[0].lines.map(l => l.line_no)).toEqual([1, 1, 2])
  })
})

it('saves a file under its name and lets go of it again', async () => {
  vi.useFakeTimers()
  const done: string[] = []
  const a = {
    href: '',
    download: '',
    click: () => done.push(`click ${a.href} ${a.download}`),
    remove: () => done.push('remove'),
  }
  vi.stubGlobal('document', {
    createElement: (tag: string) => (tag === 'a' ? a : null),
    body: { appendChild: (x: unknown) => done.push(x === a ? 'add' : 'other') },
  })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:1')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(u => void done.push(`free ${u}`))
  saveBlob(new Blob(['x']), 'a.xlsx')
  expect(done).toEqual(['add', 'click blob:1 a.xlsx', 'remove'])
  vi.advanceTimersByTime(2000)
  expect(done[3]).toBe('free blob:1')
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// The rules that turn a system report (Oracle, SAP, any export) into orders, value by value.
import { describe, expect, it } from 'vitest'
import {
  applyMapping,
  colName,
  distinctUoms,
  FIELDS,
  looksLikeHeader,
  signatureOf,
  suggestFromHeader,
  suggestUom,
} from '@/features/orders/lib/ordersMapping'
import type { FieldKey, Mapping } from '@/features/orders/lib/ordersMapping'
import { parseCsv } from '@/shared/lib/sheet'

const COLS: FieldKey[] = [
  'order_no',
  'order_date',
  'stakeholder_name',
  'item_code',
  'description',
  'uom',
  'qty',
  'unit_price',
]
const mapOf = (cols: FieldKey[], more: Partial<Mapping> = {}): Mapping => ({
  fields: Object.fromEntries(cols.map((k, i) => [k, { col: i }])),
  uom: {},
  skipNoItemCode: false,
  headerRow: false,
  ...more,
})
const row = (over: Partial<Record<FieldKey, string>> = {}, cols = COLS) => {
  const base: Partial<Record<FieldKey, string>> = {
    order_no: 'PO-1',
    order_date: '2026-12-01',
    stakeholder_name: 'Acme',
    item_code: 'X1',
    description: 'Flour',
    uom: 'kg',
    qty: '2',
    unit_price: '3',
  }
  return cols.map(k => ({ ...base, ...over })[k] ?? '')
}

describe('reading a file', () => {
  it('keeps doubled quotes, trims cells and leaves out empty rows', () => {
    expect(parseCsv('a, b \r\n"say ""hi""",2\r\n,\r\n\n c,"d"')).toEqual([
      ['a', 'b'],
      ['say "hi"', '2'],
      ['c', 'd'],
    ])
  })
  it('knows tabs, one single line and old line ends', () => {
    expect(parseCsv('a\tb\tc,d\n1\t2\t3')).toEqual([
      ['a', 'b', 'c,d'],
      ['1', '2', '3'],
    ])
    expect(parseCsv('a;b')).toEqual([['a', 'b']])
    expect(parseCsv('a,b\r1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
    expect(parseCsv('')).toEqual([])
  })
  it('chooses the separator of the first line, not of the lines under it', () => {
    expect(parseCsv('a;b\n1,2,3,4;5')).toEqual([
      ['a', 'b'],
      ['1,2,3,4', '5'],
    ])
  })
})

describe('is the first row a header?', () => {
  const under = ['PO-1', '5']
  it.each([
    ['titles', [['No', 'Qty'], under], true],
    ['only one row', [['No', 'Qty']], false],
    ['one title', [['No', ''], under], false],
    ['the same title twice', [['Qty', 'qty'], under], false],
    ['numbers', [['12', '5.5', 'Flour'], under], false],
    ['a date with a month name', [['01-DEC-2026', 'PO-1'], under], false],
    ['one number among many titles', [['A', 'B', 'C', 'D', 'E', '6'], under], true],
    ['exactly four of five titles', [['A', 'B', 'C', 'D', '5'], under], false],
  ])('%s', (_, rows, yes) => expect(looksLikeHeader(rows)).toBe(yes))
})

it('names columns as a spreadsheet does', () => {
  expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(colName)).toEqual([
    'A',
    'B',
    'Z',
    'AA',
    'AB',
    'AZ',
    'BA',
    'ZZ',
    'AAA',
  ])
})

it('recognizes a report by its width and titles', () => {
  const rows = [
    [' No ', 'Qty'],
    ['1', '2', '3'],
  ]
  expect(signatureOf(rows, true)).toBe('3|no|qty')
  expect(signatureOf(rows, false)).toBe('3|noheader')
  expect(signatureOf([['x'.repeat(3000)]], true)).toHaveLength(2000)
  expect(signatureOf([...Array.from({ length: 50 }, () => ['a']), ['a', 'b']], false)).toBe('1|noheader')
})

describe('columns suggested from their titles', () => {
  const TITLES: [string, FieldKey][] = [
    ['PO', 'order_no'],
    ['Purchase Order No', 'order_no'],
    ['Order #', 'order_no'],
    ['po_num', 'order_no'],
    ['رقم أمر الشراء', 'order_no'],
    ['PO Issuance Date', 'order_date'],
    ['Date', 'order_date'],
    ['order_date', 'order_date'],
    ['تاريخ أمر الشراء', 'order_date'],
    ['Vendor Name', 'stakeholder_name'],
    ['Supplier', 'stakeholder_name'],
    ['External Organization', 'stakeholder_name'],
    ['External organisation name', 'stakeholder_name'],
    ['اسم المورد', 'stakeholder_name'],
    ['VAT number', 'stakeholder_tax_id'],
    ['Country', 'stakeholder_country'],
    ['Delivery Terms', 'incoterm'],
    ['Curr', 'currency'],
    ['PO Currency', 'currency'],
    ['PO Line Num', 'line_no'],
    ['Line', 'line_no'],
    ['Item No', 'line_no'],
    ['Item Code', 'item_code'],
    ['Goods/service code', 'item_code'],
    ['SKU', 'item_code'],
    ['كود الصنف', 'item_code'],
    ['Item Description', 'description'],
    ['Description', 'description'],
    ['البيان', 'description'],
    ['Unit of Measure', 'uom'],
    ['Unit', 'uom'],
    ['PO Quantity', 'qty'],
    ['Qty ordered', 'qty'],
    ['HS', 'hs_code'],
    ['Customs tariff', 'hs_code'],
    ['Unit Price', 'unit_price'],
    ['Price', 'unit_price'],
    ['Total Price', 'total_price'],
    ['Amount', 'total_price'],
    ['Line total', 'total_price'],
  ]
  it.each(TITLES)('%s is %s', (title, key) => expect(suggestFromHeader([title])).toEqual({ [key]: { col: 0 } }))
  it.each([
    'Remarks',
    'Order status',
    'My date of birth',
    'Price list',
    'Units per box',
    'Line manager',
    'Amount paid',
  ])('%s is nothing', title => expect(suggestFromHeader([title])).toEqual({}))
  it('gives a column to one field only', () => {
    expect(suggestFromHeader([' Item No ', 'Item No'])).toEqual({ line_no: { col: 0 }, item_code: { col: 1 } })
  })
  it('asks for the fields without which there is no order', () => {
    expect(FIELDS.filter(f => f.required).map(f => f.key)).toEqual([
      'order_no',
      'order_date',
      'stakeholder_name',
      'item_code',
      'uom',
      'qty',
    ])
  })
})

describe('units', () => {
  const ALL = 'PCS HUR LMS KGM GRM MTN MTR CMT CMK MTK LTR GLN CMQ CBM BOX CTN ROL PLT SET PAR PK'.split(' ')
  it.each([
    ['each', 'PCS'], ['Nos', 'PCS'], ['قطعة', 'PCS'], ['hrs', 'HUR'], ['Lump Sum', 'LMS'], ['kilo', 'KGM'], ['كيلو', 'KGM'], ['gram', 'GRM'],
    ['MT', 'MTN'], ['metre', 'MTR'], ['mm', 'MTR'], ['cm', 'CMT'], ['cm2', 'CMK'], ['sqm', 'MTK'], ['Litre', 'LTR'], ['gal', 'GLN'], ['cm3', 'CMQ'],
    ['m3', 'CBM'], ['box-100', 'BOX'], ['Cartons', 'CTN'], ['roll', 'ROL'], ['pallets', 'PLT'], ['sets', 'SET'], ['pr', 'PAR'], ['packet', 'PK'],
    [' kg. ', 'KGM'], ['K.G.S', 'KGM'],
  ])('%s is %s', (text, code) => expect(suggestUom(text, ALL)).toBe(code)) // prettier-ignore
  it('takes the next best code, a code of Master Data itself, or nothing', () => {
    expect(suggestUom('KG', ['KG'])).toBe('KG')
    expect(suggestUom('box', ['CTN'])).toBe('CTN')
    expect(suggestUom('drm', ['DRM'])).toBe('DRM')
    expect(suggestUom('d.r.m', ['DRM'])).toBe('DRM')
    expect(suggestUom('barrel', ALL)).toBe('')
  })
})

describe('rows become orders', () => {
  it('fills an order and its line', () => {
    const cols: FieldKey[] = [
      ...COLS,
      'stakeholder_tax_id',
      'stakeholder_country',
      'incoterm',
      'currency',
      'hs_code',
      'line_no',
    ]
    const { orders, stats } = applyMapping(
      [
        row(
          {
            stakeholder_tax_id: '100',
            stakeholder_country: 'deu',
            incoterm: 'fob',
            currency: 'usd ',
            hs_code: '110100',
            line_no: '7',
            qty: '1,250.5',
          },
          cols,
        ),
      ],
      mapOf(cols, { uom: { KG: 'KGM' } }),
    )
    expect(orders).toEqual([
      {
        row: 1,
        problems: [],
        order_no: 'PO-1',
        order_date: '2026-12-01',
        incoterm: 'FOB',
        currency: 'USD',
        stakeholder: { tax_id: '100', name: 'Acme', country: 'DE' },
        lines: [
          {
            line_no: 7,
            item_code: 'X1',
            description_ar: '',
            description_en: 'Flour',
            uom: 'KGM',
            qty: 1250.5,
            hs_code: '110100',
            unit_price: 3,
          },
        ],
      },
    ])
    expect(stats).toEqual({ rows: 1, noOrder: 0, noItem: 0, duplicates: 0, lines: 1 })
  })
  it('counts what it leaves out', () => {
    const rows = [COLS as string[], row(), row(), row({ order_no: ' ' }), row({ item_code: '' }), row({ qty: '9' })]
    const { orders, stats } = applyMapping(rows, mapOf(COLS, { headerRow: true, skipNoItemCode: true }))
    expect(stats).toEqual({ rows: 5, noOrder: 1, noItem: 1, duplicates: 1, lines: 2 })
    expect(orders).toHaveLength(1)
    expect(applyMapping([row({ item_code: '' })], mapOf(COLS)).stats).toMatchObject({ noItem: 0, lines: 1 })
  })
  it('keeps orders apart by number and organization, whatever the capitals', () => {
    const rows = [
      row(),
      row({ order_no: 'po-1', stakeholder_name: 'ACME', item_code: 'X2' }),
      row({ stakeholder_name: 'Other' }),
      row({ order_no: 'PO-2' }),
    ]
    const { orders } = applyMapping(rows, mapOf(COLS))
    expect(orders.map(o => [o.row, o.order_no, o.stakeholder?.name, o.lines.length])).toEqual([
      [1, 'PO-1', 'Acme', 2],
      [2, 'PO-1', 'Other', 1],
      [3, 'PO-2', 'Acme', 1],
    ])
  })
  it('goes by the tax number before the name', () => {
    const cols: FieldKey[] = [...COLS, 'stakeholder_tax_id']
    const rows = [
      row({ stakeholder_tax_id: '1' }, cols),
      row({ stakeholder_tax_id: '1', stakeholder_name: 'Acme Ltd', item_code: 'X2' }, cols),
      row({ stakeholder_tax_id: '2' }, cols),
    ]
    expect(applyMapping(rows, mapOf(cols)).orders.map(o => o.lines.length)).toEqual([2, 1])
  })
  it.each([
    [
      ['3', '1', '2'],
      [1, 2, 3],
      ['B', 'C', 'A'],
    ],
    [
      ['1', '1', '2'],
      [1, 2, 3],
      ['A', 'B', 'C'],
    ],
    [
      ['2', '', '1'],
      [1, 2, 3],
      ['A', 'B', 'C'],
    ],
    [
      ['20', '10', '30'],
      [10, 20, 30],
      ['B', 'A', 'C'],
    ],
  ])('line numbers %j', (given, numbers, codes) => {
    const cols: FieldKey[] = [...COLS, 'line_no']
    const rows = given.map((line_no, i) => row({ line_no, item_code: 'ABC'[i] }, cols))
    const [o] = applyMapping(rows, mapOf(cols)).orders
    expect(o.lines.map(l => l.line_no)).toEqual(numbers)
    expect(o.lines.map(l => l.item_code)).toEqual(codes)
  })
  it.each([
    ['', '10', '4', 2.5],
    ['', '10', '3', 3.3333],
    ['0', '10', '4', 0],
    ['7', '10', '4', 7],
    ['', '0', '4', 0],
    ['', '10', '0', NaN],
    ['', '', '4', NaN],
    ['', '-1', '4', NaN],
  ])('price %s, total %s, quantity %s: %s', (unit_price, total_price, qty, price) => {
    const cols: FieldKey[] = [...COLS, 'total_price']
    expect(applyMapping([row({ unit_price, total_price, qty }, cols)], mapOf(cols)).orders[0].lines[0].unit_price).toBe(
      price,
    )
  })
  it('sorts Arabic and English descriptions', () => {
    const cols: FieldKey[] = [...COLS, 'description_ar', 'description_en']
    const line = (over: Partial<Record<FieldKey, string>>) => {
      const { description_ar, description_en } = applyMapping([row(over, cols)], mapOf(cols)).orders[0].lines[0]
      return [description_ar, description_en]
    }
    expect(line({ description: 'دقيق' })).toEqual(['دقيق', ''])
    expect(line({ description: 'دقيق', description_ar: 'طحين' })).toEqual(['طحين', ''])
    expect(line({ description: 'Flour', description_en: 'Meal' })).toEqual(['', 'Meal'])
    expect(line({ description: '', description_ar: 'طحين', description_en: 'Meal' })).toEqual(['طحين', 'Meal'])
  })
  it('uses a fixed value, and a column when the fixed value is empty', () => {
    const m = mapOf(COLS)
    m.fields.currency = { fixed: 'egpx' }
    m.fields.order_no = { col: 0, fixed: '' }
    m.fields.hs_code = {}
    m.fields.incoterm = { col: 99 }
    expect(applyMapping([row()], m).orders[0]).toMatchObject({
      order_no: 'PO-1',
      currency: 'EGP',
      incoterm: '',
      lines: [{ hs_code: '' }],
    })
  })
  it.each([
    ['2026-1-5', '2026-01-05'],
    ['2026/12/31 10:00', '2026-12-31'],
    ['2026.02.03', '2026-02-03'],
    ['5-Jan-26', '2026-01-05'],
    ['15 December 2026', '2026-12-15'],
    ['01/feb/1999', '1999-02-01'],
    ['31-12-2026', '2026-12-31'],
    ['5/1/26', '2026-01-05'],
    ['1.2.2026', '2026-02-01'],
    ['46357', '2026-12-01'],
    ['46357.75', '2026-12-01'],
    ['5-Xyz-26', ''],
    ['soon', ''],
    ['', ''],
    ...['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'].map((m, i) => [
      `9-${m}-2026`,
      `2026-${String(i + 3).padStart(2, '0')}-09`,
    ]),
  ])('date %s is %s', (text, iso) =>
    expect(applyMapping([row({ order_date: text })], mapOf(COLS)).orders[0].order_date).toBe(iso),
  )
  it('takes the date from a later line when the first has none', () => {
    const rows = [row({ order_date: '' }), row({ item_code: 'X2' }), row({ item_code: 'X3', order_date: '2026-12-09' })]
    expect(applyMapping(rows, mapOf(COLS)).orders[0].order_date).toBe('2026-12-01')
  })
})

it('counts the units of a report, most used first', () => {
  const rows = [['uom'], ['kg'], ['PCS'], [' pcs '], [''], []]
  const m = (headerRow: boolean): Mapping => ({
    fields: { uom: { col: 0 } },
    uom: {},
    skipNoItemCode: false,
    headerRow,
  })
  expect(distinctUoms(rows, m(true))).toEqual([
    { value: 'PCS', count: 2 },
    { value: 'KG', count: 1 },
  ])
  expect(distinctUoms(rows, m(false))).toHaveLength(3)
  expect(distinctUoms(rows, { ...m(true), fields: {} })).toEqual([])
  expect(distinctUoms(rows, { ...m(true), fields: { uom: { fixed: 'KG' } } })).toEqual([])
})

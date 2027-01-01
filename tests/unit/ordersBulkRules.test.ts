// Files of any format become parts for the AI, its rows become orders, and orders become a CSV file: value by value.
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { fileToChunks, ordersToCsv, rowsToOrders } from '@/features/orders/lib/ordersBulk'
import type { AiRow } from '@/features/orders/lib/ordersBulk'

const texts = async (f: File) => (await fileToChunks(f)).chunks.map(c => c.text)
const lines = (n: number) => Array.from({ length: n }, (_, i) => `row ${i + 1}`)

describe('text files', () => {
  it.each([
    ['63 rows stay together', 63, [63]],
    ['64 rows become two parts', 64, [64, 5]],
  ])('%s', async (_, n, sizes) => {
    const parts = await texts(new File([lines(n).join('\r\n')], 'A.CSV'))
    expect(parts.map(t => t!.split('\n').length)).toEqual(sizes)
    if (sizes.length > 1) expect(parts[1]).toBe('row 1\nrow 2\nrow 3\n…\nrow 64')
    else expect(parts[0]).toBe(lines(n).join('\n'))
  })
  it('leaves out rows with separators only', async () => {
    expect(await texts(new File(['a,b\n,;\t| \n\n1,2'], 'a.txt'))).toEqual(['a,b\n1,2'])
    expect(await texts(new File([' ,,\n'], 'a.tsv'))).toEqual([])
  })
  it('keeps JSON and XML whole up to 100,000 characters, then repeats only the first line', async () => {
    const small = '{\n\n"a": 1}'
    expect(await texts(new File([small], 'a.json'))).toEqual([small])
    expect(await texts(new File(['x'.repeat(99_999)], 'a.xml'))).toHaveLength(1)
    const big = ['<orders>', ...Array.from({ length: 100 }, (_, i) => `<o>${i}${'x'.repeat(1000)}</o>`)]
    const parts = await texts(new File([big.join('\n')], 'a.xml'))
    expect(parts).toHaveLength(2)
    expect(parts[1]!.startsWith('<orders>\n…\n<o>60x')).toBe(true)
    expect(await texts(new File(['\n\n' + 'x'.repeat(100_000 - 2)], 'a.json'))).toEqual(['x'.repeat(99_998)])
  })
  it.each(['md', 'html', 'htm'])('reads .%s', async ext =>
    expect(await texts(new File(['a'], `a.${ext}`))).toEqual(['a']),
  )
})

describe('Word files', () => {
  const word = async (xml: string | null) => {
    const zip = new JSZip()
    if (xml != null) zip.file('word/document.xml', xml)
    else zip.file('other.xml', '')
    return new File([await zip.generateAsync({ type: 'arraybuffer' })], 'a.docx')
  }
  it('turns table cells and paragraphs into rows', async () => {
    const cell = (t: string) => `<w:tc><w:t>${t}</w:t></w:tc>`
    const xml = `<w:p>${cell('No')}${cell('A &amp; B &lt;1&gt; &quot;x&quot; &apos;y&apos; &amp;lt;')}</w:p><w:p><w:t>a</w:t><w:tab/><w:t>b</w:t></w:p>`
    expect(await texts(await word(xml))).toEqual([`No\tA & B <1> "x" 'y' &lt;\t\na\tb`])
  })
  it('repeats the first six rows', async () => {
    const parts = await texts(
      await word(
        lines(70)
          .map(l => `<w:p>${l}</w:p>`)
          .join(''),
      ),
    )
    expect(parts[1]).toBe([...lines(6), '…', ...lines(70).slice(66)].join('\n'))
  })
  it('says when there is no text', async () => {
    await expect(fileToChunks(await word(null))).rejects.toThrow('no readable text')
  })
})

describe('PDFs and pictures', () => {
  it.each([
    ['a.pdf', 'application/pdf'],
    ['a.JPG', 'image/jpeg'],
    ['a.jpeg', 'image/jpeg'],
    ['a.png', 'image/png'],
    ['a.webp', 'image/webp'],
    ['a.gif', 'image/gif'],
  ])('%s is sent as %s', async (name, mediaType) => {
    expect(await fileToChunks(new File(['hello'], name))).toEqual({ chunks: [{ file: btoa('hello'), mediaType }] })
  })
  it('sends every byte of a large file, up to 3 MB', async () => {
    const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => i % 251)
    const [{ file }] = (await fileToChunks(new File([bytes], 'a.pdf'))).chunks
    expect(Buffer.from(file!, 'base64').equals(Buffer.from(bytes))).toBe(true)
    const max = 3 * 1024 * 1024
    expect((await fileToChunks(new File([new Uint8Array(max)], 'a.png'))).chunks).toHaveLength(1)
    await expect(fileToChunks(new File([new Uint8Array(max + 1)], 'a.png'))).rejects.toThrow('3 MB')
  })
  it('refuses the old Word format', async () => {
    await expect(fileToChunks(new File(['x'], 'a.doc'))).rejects.toThrow(
      'Old .doc files cannot be read. Open it and save it as .docx',
    )
    await expect(fileToChunks(new File(['x'], 'png'))).rejects.toThrow('not supported')
  })
})

describe('Excel files', () => {
  const book = async (fill: (wb: any) => void, name = 'a.xlsx') => {
    const ExcelJS: any = await import('exceljs/dist/exceljs.min.js')
    const wb = new (ExcelJS.default || ExcelJS).Workbook()
    fill(wb)
    return new File([await wb.xlsx.writeBuffer()], name)
  }
  it('writes every kind of cell as text, sheet by sheet', async () => {
    const f = await book(wb => {
      const a = wb.addWorksheet('One')
      a.getCell('A1').value = ' two   spaces '
      a.getCell('C1').value = new Date('2026-12-01T00:00:00Z')
      a.getCell('D1').value = { formula: '1+1', result: 2 }
      a.getCell('E1').value = { text: 'link', hyperlink: 'https://example.com' }
      a.getCell('F1').value = { richText: [{ text: 'ri' }, { text: 'ch' }] }
      a.getCell('G1').value = { error: '#N/A' }
      a.getCell('H1').value = 0
      wb.addWorksheet('Two').addRow(['x'])
      wb.addWorksheet('Empty')
    }, 'a.xlsm') // prettier-ignore
    expect(await fileToChunks(f)).toEqual({
      chunks: [{ text: 'Sheet: One\ntwo spaces\t\t2026-12-01\t2\tlink\trich\t\t0' }, { text: 'Sheet: Two\nx' }],
    })
  })
  it.each([
    [['Header', 'Detail'], true],
    [[' header ', 'DETAIL', 'Lists'], true],
    [['Header', 'Other'], undefined],
    [['Other', 'Detail'], undefined],
  ])('tabs %j: our own form is %s', async (tabs, form) => {
    const f = await book(wb => tabs.forEach(t => wb.addWorksheet(t).addRow(['x'])))
    const r = await fileToChunks(f)
    expect(r.form).toBe(form)
    expect(r.chunks).toHaveLength(form ? 0 : 2)
  })
})

describe('AI rows become orders', () => {
  const row = (over: AiRow = {}): AiRow => ({
    order_no: ' PO-1 ', order_date: '2026-12-01T10:00', stakeholder_name: ' Acme ', item_code: ' X1 ', uom: ' kg ', qty: 2, unit_price: 3, line_no: 1, ...over,
  }) // prettier-ignore
  it('fills an order and its line', () => {
    const more = {
      stakeholder_tax_id: ' 100 ',
      stakeholder_country: 'deu',
      incoterm: ' fob ',
      currency: ' usdx',
      description_ar: ' دقيق ',
      description_en: ' Flour ',
      hs_code: ' 1101 ',
    }
    expect(rowsToOrders([row(more)])).toEqual([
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
    ])
  })
  it('leaves empty what is not there', () => {
    expect(rowsToOrders([{}])).toEqual([
      {
        row: 1, problems: [], order_no: '', order_date: '', incoterm: '', currency: '', stakeholder: { tax_id: '', name: '', country: 'EG' },
        lines: [{ line_no: 1, item_code: '', description_ar: '', description_en: '', uom: '', qty: NaN, hs_code: '', unit_price: NaN }],
      },
    ]) // prettier-ignore
  })
  it('groups by number and organization, whatever the capitals, and completes the header from later rows', () => {
    const first = row({ order_date: '', incoterm: '', currency: '' })
    const later = row({ order_no: 'po-1', stakeholder_name: 'ACME', line_no: 2, incoterm: 'dap', currency: 'egpx' })
    const last = row({ line_no: 3, order_date: '2027-01-01', incoterm: 'exw', currency: 'eur' })
    const orders = rowsToOrders([
      first,
      later,
      last,
      row({ stakeholder_name: 'Other' }),
      row({ stakeholder_tax_id: '9' }),
      row({ stakeholder_tax_id: '9', stakeholder_name: 'New name', line_no: 2 }),
    ])
    expect(orders.map(o => [o.row, o.lines.length])).toEqual([[1, 3], [2, 1], [3, 2]]) // prettier-ignore
    expect(orders[0]).toMatchObject({ order_date: '2026-12-01', incoterm: 'DAP', currency: 'EGP' })
  })
  it.each([
    ['the same line', {}, 1],
    ['the same line without a number', { line_no: undefined }, 1],
    ['another number', { line_no: 2 }, 2],
    ['another good', { item_code: 'X2' }, 2],
    ['another quantity', { qty: 9 }, 2],
    ['another price', { unit_price: 9 }, 2],
  ])('%s', (_, over, count) => expect(rowsToOrders([row(), row(over)])[0].lines).toHaveLength(count))
  it.each([
    [
      [3, 1, 2],
      [1, 2, 3],
      ['B', 'C', 'A'],
    ],
    [
      [1, 1, 2],
      [1, 2, 3],
      ['A', 'B', 'C'],
    ],
    [
      [2, undefined, 1],
      [1, 2, 3],
      ['A', 'B', 'C'],
    ],
    [
      [20, 10, 30],
      [10, 20, 30],
      ['B', 'A', 'C'],
    ],
  ])('line numbers %j', (given, numbers, codes) => {
    const [o] = rowsToOrders(given.map((line_no, i) => row({ line_no, item_code: 'ABC'[i] })))
    expect(o.lines.map(l => l.line_no)).toEqual(numbers)
    expect(o.lines.map(l => l.item_code)).toEqual(codes)
  })
})

describe('the CSV download', () => {
  const order = (over = {}, line = {}) => ({
    order_no: 'PO-1', order_date: '2026-12-01', incoterm: 'FOB', currency: 'USD', status: 'open', stakeholder_tax: '100', stakeholder_name: 'Acme', stakeholder_country: 'EG',
    lines: [{ line_no: 1, item_code: 'X1', description_ar: 'دقيق', description_en: 'Flour', uom: 'KG', qty: 3, hs_code: '1101', unit_price: 0.335, ...line }], ...over,
  }) // prettier-ignore
  const csv = async (kind: 'PO' | 'SO', orders: ReturnType<typeof order>[]) =>
    new TextDecoder('utf-8', { ignoreBOM: true }).decode(await ordersToCsv(kind, orders).arrayBuffer())
  const HEAD =
    'Order Date,External Organization Tax ID,External Organization Name,External Organization Country,Incoterm,Currency,Status,Line no,Internal goods/service code,Goods/Service Description (Arabic),Goods/Service Description (English),Goods/Service UOM,Goods/Service QTY,Goods/Service HS Code,Goods/Service Unit Price,Total Goods/Service Price,Unique Key,Approved On,Approved By,Approval Number,Ready On'
  const BILL = (w: string) => ['Tax ID', 'Name', 'Country'].map(x => `,${w} ${x}`).join('')
  it('has one row for each line', async () => {
    const rest = { total_price: 7, line_key: 'K1' }
    const approval = { approved_on: '2026-12-02', approved_by: 'Mona', approval_ref: 'ERP-7', ready_on: '2027-01-04' }
    const billing = { tax_id: 'T9', name: 'Trade House', country_code: 'TR' }
    expect(await csv('PO', [order(), order({ order_no: 'PO-2', status: undefined, ...approval, billing }, rest)])).toBe(
      `\uFEFFPurchase Order Number,${HEAD}${BILL('Billed By')}\r\nPO-1,2026-12-01,100,Acme,EG,FOB,USD,open,1,X1,دقيق,Flour,KG,3,1101,0.335,1.01,,,,,,,,\r\nPO-2,2026-12-01,100,Acme,EG,FOB,USD,,1,X1,دقيق,Flour,KG,3,1101,0.335,7,K1,2026-12-02,Mona,ERP-7,2027-01-04,T9,Trade House,TR`,
    )
    expect(await csv('SO', [])).toBe(`\uFEFFSales Order Number,${HEAD}${BILL('Bill To')}`)
    expect(ordersToCsv('PO', []).type).toBe('text/csv;charset=utf-8')
  })
  it('puts quotes around commas, quotes and line breaks', async () => {
    const row = (
      await csv('PO', [
        order({
          order_no: 'a,b',
          stakeholder_tax: 'c"d"',
          stakeholder_name: 'e\nf',
          stakeholder_country: 'g\rh',
          incoterm: null as unknown as string,
        }),
      ])
    ).split('\r\n')[1]
    expect(row.startsWith('"a,b",2026-12-01,"c""d""","e\nf","g\rh",,USD')).toBe(true)
  })
})

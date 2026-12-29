import { describe, expect, it } from 'vitest'
import type { Picked, QueueLine } from '@/features/shipments/lib/goods'
import { cargoToSave, changes, compare, invoiceRows, packingOf, withInvoice } from '@/features/shipments/lib/readPapers'

const line = (id: string, available: number, approved = available) =>
  ({ id, order_no: 'PO-1', line_no: 1, item_code: id, uom: 'KG', available, approved }) as QueueLine
const [YARN, DYE, WAX] = [line('YARN', 40, 100), line('DYE', 5), line('WAX', 9)]
const LINES = [YARN, DYE, WAX]
const goods = (...picked: [QueueLine, string][]): Picked[] => picked.map(([l, qty]) => ({ line: l, qty }))
const row = (more: object) => ({ name: 'x', uom: 'KGS', same_unit: true, ...more })
const results = (rows: object[], picked: Picked[]) =>
  compare(invoiceRows({ rows }, LINES), picked).map(c => `${c.line?.id ?? c.name} ${c.result}`)

describe('an invoice beside the entered goods', () => {
  it('says for each line whether the quantity is the same', () => {
    const picked = goods([YARN, '25'])
    expect(results([row({ line: 1, qty: 25 })], picked)).toEqual(['YARN IS_SAME'])
    expect(results([row({ line: 1, qty: 30 })], picked)).toEqual(['YARN HAS_MORE'])
    expect(results([row({ line: 1, qty: 20 })], picked)).toEqual(['YARN HAS_LESS'])
    expect(results([row({ line: 1, qty: 41 })], picked)).toEqual(['YARN NOT_FREE'])
    expect(results([row({ line: 1, qty: 2, same_unit: false })], picked)).toEqual(['YARN UNIT'])
  })
  it('adds up the rows of one order line, without errors of decimals', () => {
    const rows = [row({ line: 1, qty: 0.1 }), row({ line: 1, qty: '0.2' })]
    expect(results(rows, goods([YARN, '0.3']))).toEqual(['YARN IS_SAME'])
    const [mixed] = compare(
      invoiceRows({ rows: [...rows, row({ line: 1, qty: 3, uom: 'CTN', same_unit: false })] }, LINES),
      [],
    )
    expect(mixed.invoiced).toEqual([
      { qty: 0.3, uom: 'KG' },
      { qty: 3, uom: 'CTN' },
    ])
    expect(mixed.result).toBe('UNIT')
  })
  it('names what only one side has', () => {
    const rows = [row({ line: 2, qty: 5 }), row({ line: 99, qty: 1, name: 'Tape' }), row({ qty: 2, name: 'Boxes' })]
    expect(results(rows, goods([YARN, '25']))).toEqual([
      'YARN NOT_INVOICED',
      'DYE NOT_ENTERED',
      'Tape NO_ORDER',
      'Boxes NO_ORDER',
    ])
  })
  it('leaves out rows without a quantity, and answers that are none', () => {
    expect(invoiceRows({ rows: [row({ line: 1, qty: 0 }), row({ line: 1 }), 'x', null] }, LINES)).toEqual([])
    expect(invoiceRows(null, LINES)).toEqual([])
    expect(invoiceRows({ rows: 'none' }, LINES)).toEqual([])
  })
  it('its quantities are taken over up to what is free, and goods it does not have stay', () => {
    const picked = goods([YARN, '25'], [WAX, '9'])
    const compared = compare(
      invoiceRows({ rows: [row({ line: 1, qty: 50 }), row({ line: 2, qty: 4 })] }, LINES),
      picked,
    )
    const next = withInvoice(compared, picked)
    expect(next.map(p => `${p.line.id} ${p.qty}`)).toEqual(['YARN 40', 'WAX 9', 'DYE 4'])
    expect(changes(next, picked)).toBe(true)
    expect(changes(goods([YARN, '25.0']), goods([YARN, '25']))).toBe(false)
    const other = compare(invoiceRows({ rows: [row({ line: 1, qty: 2, same_unit: false })] }, LINES), picked)
    expect(withInvoice(other, picked)).toEqual(picked)
  })
})

describe('a packing list', () => {
  it('gives the total that it states', () => {
    const total = { packages: 12, net_weight: 480, gross_weight: 500.5, volume: 3.2 }
    expect(packingOf([{ rows: [], total }])).toEqual({
      cargo: { packages: '12', net_kg: '480', gross_kg: '500.5', volume_m3: '3.2' },
      differs: [],
    })
  })
  it('without a total its rows are added up, across the parts of the file', () => {
    const one = { packages: 2, gross_weight: 10.1, volume: 0.1 }
    expect(packingOf([{ rows: [one, one] }, { rows: [one] }])?.cargo).toEqual({
      ...{ packages: '6', gross_kg: '30.3', volume_m3: '0.3', net_kg: '' },
    })
    // a row that does not say it: the sum would be too small
    expect(packingOf([{ rows: [one, { packages: 1 }] }])?.cargo).toMatchObject({ packages: '3', gross_kg: '' })
  })
  it('the last total counts, and a sum that is more than 1% away is said', () => {
    const rows = [{ gross_weight: 100, volume: 2 }]
    const read = packingOf([
      { rows, total: { gross_weight: 90 } },
      { rows, total: { gross_weight: 230, volume: 4.01 } },
    ])
    expect(read).toMatchObject({ cargo: { gross_kg: '230', volume_m3: '4.01' }, differs: ['gross_kg'] })
  })
  it('other units become kilograms and cubic metres', () => {
    const total = { gross_weight: 1000, volume: 100 }
    expect(packingOf([{ rows: [], total, weight_unit: 'LB', volume_unit: 'CFT' }])?.cargo).toMatchObject({
      ...{ gross_kg: '453.592', volume_m3: '2.832' },
    })
    expect(packingOf([{ rows: [], total: { gross_weight: 1.5 }, weight_unit: 'TON' }])?.cargo.gross_kg).toBe('1500')
  })
  it('weights and sizes of one package count for all packages of the row', () => {
    const rows = [{ packages: 10, gross_weight: 20, weight_each: true, length: 50, width: 40, height: 30 }]
    expect(packingOf([{ rows, size_unit: 'CM' }])?.cargo).toMatchObject({ gross_kg: '200', volume_m3: '0.6' })
    expect(packingOf([{ rows: [{ packages: 4, volume: 0.5, volume_each: true }] }])?.cargo.volume_m3).toBe('2')
  })
  it('nothing found is nothing, and only filled boxes are saved', () => {
    expect(packingOf([{ rows: [{ gross_weight: 0 }] }, null])).toBeNull()
    expect(cargoToSave(null)).toBeNull()
    expect(cargoToSave({ packages: '', net_kg: ' ', gross_kg: '', volume_m3: '' })).toBeNull()
    expect(cargoToSave({ packages: '3', net_kg: '', gross_kg: '12.5', volume_m3: '' })).toEqual({
      ...{ packages: 3, gross_kg: 12.5 },
    })
  })
})

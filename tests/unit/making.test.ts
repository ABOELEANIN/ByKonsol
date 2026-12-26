import { describe, expect, it } from 'vitest'
import {
  certificateOf,
  compared,
  goodsFile,
  orderForm,
  outsideForm,
  over,
  pickKey,
  pickLabel,
  pickOf,
  picksFor,
  placesFile,
  shareOf,
  type Goods,
  type LotPlace,
  type Making,
  type Material,
  type Order,
} from '@/features/zones/lib/making'
import { periodFile, spread, type Period, type PeriodLine } from '@/features/zones/lib/zones'

const material = (item_code: string, lot_no: string | null, part: Partial<Material>): Material => ({
  ...{ item_code, lot_no, uom: 'KG', issued: 0, returned: 0, scrap: 0, loss: 0, byproduct: 0, used: 0 },
  ...part,
})
const order = {
  ...{ id: 'o1', order_no: 'PRD-1', regime: 'ECONOMIC_ZONE', item_code: 'CLOTH', planned: 100, produced: 95 },
  ...{ started_on: '2026-03-01', finished_on: '2026-03-09', note: null, status: 'FINISHED' },
  expected: [
    { item_code: 'YARN', qty: 90.5, uom: 'KG' },
    { item_code: 'DYE', qty: 2, uom: 'KG' },
    { item_code: 'YARN', qty: 4.5, uom: 'KG' },
  ],
  materials: [
    material('YARN', 'D-1/1', { issued: 60.1, returned: 0.1, used: 60 }),
    material('YARN', 'D-2/1', { issued: 40, scrap: 5, used: 35 }),
    material('LABEL', null, { issued: 7, used: 7 }),
    material('BRAN', null, { byproduct: 3 }),
  ],
} as Order
const lot = { regime: 'ECONOMIC_ZONE', item_code: 'YARN', lot_no: 'D-1/1', uom: 'KG', in_store: 12.5 } as LotPlace
const goods = { regime: 'ECONOMIC_ZONE', item_code: 'LABEL', uom: null, on_hand: 3 } as Goods

describe('a production order in a zone', () => {
  it('sets what was taken beside the bill of material, lot by lot together', () => {
    const rows = compared(order)
    expect(rows).toEqual([
      { item_code: 'YARN', uom: 'KG', taken: 100, expected: 95 },
      { item_code: 'DYE', uom: 'KG', taken: 0, expected: 2 },
      { item_code: 'LABEL', uom: 'KG', taken: 7, expected: null },
    ])
    expect(rows.map(over)).toEqual([5, -2, null])
  })
  it('offers only what can be taken from the store of its own zone, never its product', () => {
    const all = {
      lots: [lot, { ...lot, lot_no: 'D-9/1', in_store: 0 }, { ...lot, regime: 'FREE_ZONE' }],
      goods: [goods, { ...goods, item_code: 'CLOTH' }, { ...goods, item_code: 'GONE', on_hand: 0 }],
    } as Making
    expect(picksFor('ISSUE', order, all).map(pickKey)).toEqual(['YARN|D-1/1', 'LABEL|'])
    expect(picksFor('ISSUE', order, all).map(pickLabel)).toEqual(['YARN · D-1/1 · 12.5 KG', 'LABEL · 3'])
    expect(pickOf(picksFor('ISSUE', order, all), 'YARN|D-1/1')).toEqual({ item_code: 'YARN', lot_no: 'D-1/1' })
    expect(pickOf(picksFor('ISSUE', order, all), 'LABEL|')).toEqual({ item_code: 'LABEL', lot_no: '' })
    expect(pickOf([], '')).toEqual({ item_code: '', lot_no: '' })
  })
  it('offers what is in work when goods come back or are lost', () => {
    expect(picksFor('SCRAP', order, {} as Making).map(p => [pickKey(p), p.left])).toEqual([
      ['YARN|D-1/1', 60],
      ['YARN|D-2/1', 35],
      ['LABEL|', 7],
    ])
  })
  it('starts a certificate with its product and the parts in it, local ones without a value', () => {
    const c = certificateOf(order)
    expect(c).toMatchObject({ item_code: 'CLOTH', quantity: 95, made_on: '2026-03-09', production_ref: 'PRD-1' })
    expect(c.lines.map(l => [l.kind, l.item_code, l.lot_no, l.quantity])).toEqual([
      ['FOREIGN', 'YARN', 'D-1/1', 60],
      ['FOREIGN', 'YARN', 'D-2/1', 35],
      ['LOCAL', 'LABEL', null, 7],
    ])
  })
  it('opens its window with its own words, or empty from today', () => {
    expect(orderForm('2026-04-01', order)).toEqual({
      ...{ id: 'o1', order_no: 'PRD-1', regime: 'ECONOMIC_ZONE', item_code: 'CLOTH' },
      ...{ planned: '100', started_on: '2026-03-01', note: '' },
    })
    expect(orderForm('2026-04-01')).toMatchObject({ id: '', planned: '', started_on: '2026-04-01' })
    expect(outsideForm('2026-04-01')).toMatchObject({ kind: 'LOCAL_IN', moved_on: '2026-04-01' })
  })
})

describe('a part of an order', () => {
  it('takes its share of what is in work, by what is left to make', () => {
    const o = { planned: 120, in_parts: 20 }
    expect(shareOf(o, 25, 60)).toBe(15)
    expect(shareOf(o, 100, 60)).toBe(60)
    expect(shareOf(o, 500, 60)).toBe(60)
    expect(shareOf(o, 1, 1 / 3)).toBe(0.003333)
  })
  it('suggests nothing without a quantity, or when everything planned was delivered', () => {
    expect(shareOf({ planned: 120, in_parts: 20 }, 0, 60)).toBe(0)
    expect(shareOf({ planned: 120, in_parts: 120 }, 5, 60)).toBe(0)
  })
})

describe('files and periods with production', () => {
  it('writes the four places and the balance of other goods', () => {
    expect(placesFile([lot])[0]).toMatchObject({ LOT: 'D-1/1', 'IN STORE': 12.5 })
    expect(goodsFile([goods])[0]).toMatchObject({ CODE: 'LABEL', 'ON HAND': 3 })
  })
  it('names the places of a lot in a period only when some of it is not in the store', () => {
    const line = { item_code: 'YARN', lot_no: 'D-1/1', book: 5, in_store: 5, in_work: 0 } as PeriodLine
    expect(spread(line)).toBe(false)
    expect(spread({ ...line, waste: 1 })).toBe(true)
    expect(periodFile({} as Period, [{ ...line, waste: 1 }])[0]).toMatchObject({ 'SCRAP AND LOSS': 1 })
  })
})

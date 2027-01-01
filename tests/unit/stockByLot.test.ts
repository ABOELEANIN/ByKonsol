// @vitest-environment jsdom
// Stock by lot (docs/adr/0085): the lots of a loading, the receipt of an unloading, and the tab STOCK of WAREHOUSE.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import NextCard from '@/features/shipments/components/detail/NextCard'
import { StockByLot } from '@/features/shipments/components/stock/StockByLot'
import { proposed, newContent } from '@/features/development/lib/forms'
import { oldestFirst, tabOf, toName, warehouseForm, warehouseSave } from '@/features/shipments/lib/next'
import type { StockLot, Warehouse, WarehouseRow } from '@/features/shipments/lib/next'
import { complete, fits, receiptForm, restOf } from '@/features/shipments/lib/receipt'
import { openingReady, stepReady, waysOf, type Entry, type Lot, type Stock } from '@/features/shipments/lib/stock'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/warehouse' }))

const lot = (part: Partial<StockLot>): StockLot => ({
  ...{ lot: 'L-1', have: 25, may: 25, customs: false, day: '2026-12-01', by_hand: false, own_use: false },
  ...part,
})
const line = { id: 'l1', order: 'SO-1', line: 1, code: 'A', name: 'Pumps', uom: 'PCS', qty: 40, stocked: true }
const nobody = { at: null, by: null, paper: null, note: null, reopened: null }
const load: Warehouse = {
  ...{ kind: 'LOAD', state: 'OPEN', module: 'LOU', may: true, place: null, vessel: null, expected: null },
  ...{ ...nobody, equipment: null },
  lines: [
    {
      ...{ ...line, done: null, damaged: null, held: null, counted: true },
      lots: [lot({}), lot({ lot: 'L-2', have: 30, may: 5, customs: true }), lot({ lot: 'L-3', have: 20, may: 20 })],
    },
  ],
}
const sites = [
  { code: 'MAIN', name: 'Main store', customs: false },
  { code: 'ZONE', name: null, customs: true },
]
const unloaded: Warehouse = {
  ...{ ...load, kind: 'UNLOAD', module: 'LIN', state: 'DONE', at: '2026-12-29T08:00:00Z', by: 'Sam' },
  receipt: { waits: true, earlier: false, may: true, sites, site: 'MAIN' },
  lines: [{ ...line, done: 40, damaged: 3, held: null, counted: true, got: [], lots: [lot({ by_hand: true })] }],
}
const entry: Entry = {
  ...{ id: 'e1', kind: 'LOADING', back: false, qty: -5, damaged: 0, day: '2026-12-29', at: '2026-12-29T08:00:00Z' },
  ...{ paper: 'GDN-1', why: null, by: 'Sam', shipment: 's1', ref: 'NIL-LOU-DOMT-0001' },
}
const kept: Lot = {
  ...{ item: 'A', name: 'Pumps', uom: 'PCS', lot: 'L-1', site: 'MAIN', day: '2026-12-01', source: 'RECEIPT' },
  ...{ party: 'Maker A', paper: 'GRN-1', got: 40, loaded: 5, usable: 32, held: 3, may: 32, under_customs: false },
  ...{ fixed: false, own: false, origin: 'EG', proven: false, value: 400, currency: 'EGP', entries: [entry] },
}
const stock: Stock = { may: true, customs: false, sites, lots: [kept] }

let calls: ReturnType<typeof fakeDb>
const db = (answers: Record<string, unknown>) => {
  calls = fakeDb(answers)
  now.db = calls.db
}
const sent = (fn: string) => calls.last(`rpc.${fn}`, 'call') as Record<string, Record<string, unknown>>
const card = async (next: Warehouse) => {
  const page = await partOf(NextCard, { shipmentId: 's1', next })
  await page.unfold()
  return page
}
type Page = { at: HTMLElement }
/** Fills in the box under this heading */
const fill = async (page: Page, heading: string, value: string) => {
  const label = [...page.at.querySelectorAll('label')].find(l => l.textContent?.startsWith(heading))
  const box = label?.querySelector<HTMLInputElement>('input,select,textarea')
  if (!box) throw new Error(`No field "${heading}"`)
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value')?.set?.call(box, value)
    box.dispatchEvent(new Event(box.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })
}
beforeEach(() => document.body.replaceChildren())

it('proposes the oldest lots first, and only what may be loaded', () => {
  const lots = load.lines[0].lots!
  expect(oldestFirst(lots, 40)).toEqual({ 'L-1': '25', 'L-2': '5', 'L-3': '10' })
  expect(oldestFirst(lots, 10)).toEqual({ 'L-1': '10' })
  expect(oldestFirst([lot({ may: 0.3 }), lot({ lot: 'L-2' })], 0.4)).toEqual({ 'L-1': '0.3', 'L-2': '0.1' })
  expect(toName(load.lines[0], 100)).toBe(75)
  expect(toName(load.lines[0], 10)).toBe(10)
  const form = warehouseForm(load, new Date('2026-12-30T10:00:00Z'))
  form.lines.l1.lots!['L-3'] = ''
  expect(warehouseSave(form).lots).toEqual({
    l1: [
      { lot: 'L-1', qty: '25' },
      { lot: 'L-2', qty: '5' },
    ],
  })
})

it('the lots of a receipt make what was unloaded, and what is damaged', () => {
  const form = receiptForm(unloaded)
  const [l] = unloaded.lines
  expect(form).toMatchObject({ site: 'MAIN', lines: { l1: [{ lot: '', qty: '40', damaged: '3' }] } })
  expect(complete(unloaded, form)).toBe(false)
  const rows = [{ lot: 'N-1', qty: '30.5', damaged: '3' }]
  expect(fits(l, rows)).toBe(false)
  expect(restOf(l, rows)).toEqual({ lot: '', qty: '9.5', damaged: '0' })
  const both = { l1: [...rows, { lot: 'N-2', qty: '9.5', damaged: '0' }] }
  expect(complete(unloaded, { ...form, lines: both })).toBe(false)
  expect(complete(unloaded, { ...form, paper: 'GRN-9', lines: both })).toBe(true)
  expect(complete(unloaded, { site: '', paper: 'GRN-9', lines: both })).toBe(false)
})

it('puts each shipment in its tab', () => {
  const row = { kind: 'UNLOAD', state: 'OPEN' } as WarehouseRow
  const states = (['OPEN', 'RECEIVE', 'DONE', 'EARLIER'] as const).map(state => tabOf({ ...row, state }))
  expect(states).toEqual(['UNLOAD', 'RECEIVE', 'DONE', 'EARLIER'])
})

it('offers for a lot only what this person can do with it', () => {
  expect(waysOf(kept, stock)).toEqual(['HELD', 'USABLE', 'DISCARDED', 'CORRECTION'])
  expect(waysOf({ ...kept, held: 0, fixed: true }, stock)).toEqual(['HELD'])
  expect(waysOf(kept, { may: false, customs: true })).toEqual([])
  const under = { ...kept, own: true, under_customs: true, may: 2 }
  expect(waysOf(under, { may: true, customs: true })).toEqual(['CUSTOMS'])
  expect(stepReady('CORRECTION', { qty: '-2', paper: '', why: 'Missing' })).toBe(true)
  expect(stepReady('HELD', { qty: '-2', paper: '', why: 'Missing' })).toBe(false)
  expect(stepReady('CUSTOMS', { qty: '2', paper: '', why: 'x' })).toBe(false)
  const opening = { item: 'A', name: '', lot: 'O-1', qty: '5', site: '', day: '2026-12-01', paper: 'COUNT-1' }
  expect(openingReady(opening, sites)).toBe(false)
  expect(openingReady(opening, [])).toBe(true)
})

it('the lines from the lots fill the form of the local content', () => {
  const found = { currency: 'USD', lines: [{ item_code: 'A', value: 4, local_pct: 100, evidence: null }] }
  const form = proposed(newContent('CALCULATION'), found)
  expect(form.head.currency).toBe('USD')
  expect(form.lines).toEqual([expect.objectContaining({ item_code: 'A', value: '4', kind: 'COMPONENT' })])
})

it('the warehouse loads from the lots that are there', async () => {
  db({ 'rpc.fn_warehouse_save': { ...load, state: 'DONE' } })
  const page = await card(load)
  await page.press('ENTER THE LOADING')
  expect(page.text()).toContain('L-2')
  await page.press('SAVE')
  expect(sent('fn_warehouse_save').p.lots).toEqual({
    l1: [
      { lot: 'L-1', qty: '25' },
      { lot: 'L-2', qty: '5' },
      { lot: 'L-3', qty: '10' },
    ],
  })
})

it('an unloading waits for the GRN and the lot numbers, and then the goods are in stock', async () => {
  const got = [{ lot: 'N-1', qty: 40, damaged: 3 }]
  const now = { ...unloaded, receipt: { ...unloaded.receipt!, waits: false }, lines: [{ ...unloaded.lines[0], got }] }
  db({ 'rpc.fn_receipt_save': now })
  const page = await card(unloaded)
  expect(page.button('BRING INTO STOCK')?.disabled).toBe(true)
  expect(page.text()).toContain('Do not enter the same goods twice')
  await fill(page, 'GOODS RECEIPT NUMBER', 'GRN-9')
  await fill(page, 'QUANTITY', '30')
  expect(page.text()).toContain('The lots have to make 40')
  await page.press('+ ANOTHER LOT NUMBER')
  await page.press('REMOVE THIS LOT')
  await fill(page, 'LOT NUMBER', 'N-1')
  await fill(page, 'QUANTITY', '40')
  await fill(page, 'OF THEM DAMAGED', '3')
  await fill(page, 'KEPT AT', 'ZONE')
  await page.press('BRING INTO STOCK')
  const line = { l1: [{ lot: 'N-1', qty: '40', damaged: '3' }] }
  expect(sent('fn_receipt_save')).toEqual({ p_shipment: 's1', p: { paper: 'GRN-9', site: 'ZONE', lines: line } })
  expect(page.button('BRING INTO STOCK')).toBeUndefined()
  const reads = await card({ ...unloaded, may: false, receipt: { ...unloaded.receipt!, may: false } })
  expect(reads.text()).toContain('waits for the GRN and the lot number')
})

it('the tab STOCK shows a lot with its history, and records what happens to it', async () => {
  db({ 'rpc.fn_stock_home': stock, 'rpc.fn_stock_step': 'e2' })
  const page = await partOf(StockByLot, {})
  await page.unfold()
  for (const said of ['32 PCS usable', '3 PCS in quarantine', 'Maker A', 'Without a paper', 'NIL-LOU-DOMT-0001'])
    expect(page.text()).toContain(said)
  await page.press('CORRECT THE QUANTITY')
  await fill(page, 'QUANTITY', '-2')
  expect(page.button('SAVE')?.disabled).toBe(true)
  await fill(page, 'WHY', 'Missing')
  await page.press('SAVE')
  expect(sent('fn_stock_step').p).toMatchObject({ way: 'CORRECTION', item: 'A', lot: 'L-1', qty: '-2', why: 'Missing' })
})

it('Customs records the local sale of a lot whose duty is not paid', async () => {
  const under = { ...kept, own: true, under_customs: true, may: 2, origin: null, entries: [{ ...entry, back: true }] }
  db({ 'rpc.fn_stock_home': { ...stock, may: false, customs: true, lots: [under] }, 'rpc.fn_stock_customs': 'e3' })
  const page = await partOf(StockByLot, {})
  await page.unfold()
  expect(page.text()).toContain('The duty is not paid')
  expect(page.text()).toContain('Taken back')
  expect(page.button('+ OPENING STOCK')).toBeUndefined()
  await page.press('RECORD THE LOCAL SALE')
  await page.press('CANCEL')
  await page.press('RECORD THE LOCAL SALE')
  await fill(page, 'QUANTITY', '4')
  await fill(page, 'NUMBER OF THE DECLARATION', 'ICD-9')
  await page.press('SAVE')
  expect(sent('fn_stock_customs').p).toMatchObject({ item: 'A', lot: 'L-1', qty: '4', paper: 'ICD-9' })
})

it('opening stock needs goods, a lot number and a paper, and a search asks again', async () => {
  db({ 'rpc.fn_stock_home': { ...stock, lots: [] } })
  const page = await partOf(StockByLot, {})
  expect(page.text()).toContain('NOTHING IN STOCK YET')
  await page.press('+ OPENING STOCK')
  await fill(page, 'LOT NUMBER', 'O-1')
  await fill(page, 'QUANTITY', '5')
  await fill(page, 'PAPER THAT PROVES IT', 'COUNT-1')
  expect(page.button('SAVE')?.disabled).toBe(true)
  expect(page.text()).not.toContain('ZONE')
  await page.press('CANCEL')
  await page.type(' L-1 ', '[aria-label="Goods or lot number"]')
  await act(async () => page.button('SEARCH')?.click())
  expect(sent('fn_stock_home')).toEqual({ p_q: 'L-1' })
  db({ 'rpc.fn_stock_home': { error: { message: 'Not allowed' } } })
  expect((await partOf(StockByLot, {})).text()).toContain('Not allowed')
})

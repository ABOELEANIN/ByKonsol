// @vitest-environment jsdom
// Production in the zones as a person uses it: orders, their material, where the goods are, and goods without an import line.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Production } from '@/features/zones/components/Production'
import type { Zones } from '@/features/zones/hooks/useZones'
import type { Goods, LotPlace, Making, Move, Order } from '@/features/zones/lib/making'
import { zoneData } from '@/features/zones/data/zones'
import type { Db } from '@/infra/supabase/types'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { backend, downloadCsv } = vi.hoisted(() => ({ backend: { is: {} as object }, downloadCsv: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('@/shared/lib/download', () => ({ downloadCsv }))

const yarn = {
  ...{ item_code: 'YARN', lot_no: 'L1', uom: 'KGM', issued: 12, returned: 2, scrap: 1, loss: 0, byproduct: 0 },
  used: 9,
}
const box = { ...yarn, item_code: 'BOX', lot_no: null, uom: null, issued: 5, returned: 0, scrap: 0, used: 5 }
const move = {
  ...{ id: 7, kind: 'ISSUE', item_code: 'YARN', lot_no: 'L1', qty: 12, moved_on: '2026-12-02', reason: null },
  ...{ reverses_id: null, undone: false, by: 'Mona' },
} as Move
const order = {
  ...{ id: 'o1', order_no: 'PO-1', regime: 'FREE_ZONE', item_code: 'SHIRT', description: 'Shirt', uom: 'EA' },
  ...{ planned: 100, started_on: '2026-12-01', status: 'OPEN', produced: null, finished_on: null, note: null },
  ...{ reason: null, recipe_version: 1, prepared_by: 'Mona', finished_by: null, materials: [yarn, box] },
  ...{ expected: [{ item_code: 'YARN', qty: 8, uom: 'KGM' }], moves: [move], in_parts: 20, part_of: null },
} as Order
const lot = {
  ...{ regime: 'FREE_ZONE', item_code: 'YARN', lot_no: 'L1', description: 'Yarn', uom: 'KGM', book: 20 },
  ...{ in_store: 8, in_work: 9, in_products: 2, waste: 1 },
} as LotPlace
const thread = {
  ...{ regime: 'FREE_ZONE', item_code: 'THREAD', description: null, uom: 'KGM', received: 30, made: 0 },
  ...{ byproduct: 0, used: 4, in_work: 0, waste: 0, exported: 0, sold: 0, gone: 1, on_hand: 25 },
} as Goods
const paper = {
  ...{ ...move, id: 9, kind: 'LOCAL_IN', item_code: 'THREAD', qty: 30, regime: 'FREE_ZONE', reference: 'INV-5' },
}

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<{ m: Zones }>>>
const told = vi.fn()
const certificate = vi.fn()
async function show(making: Partial<Making> | { error: { message: string } }, answers: object = {}) {
  const all = 'error' in making ? making : { orders: [], lots: [], goods: [], outside: [], ...making }
  server = fakeDb({ 'rpc.fn_zone_making': all, ...answers })
  backend.is = server.db
  const change = async (run: () => PromiseLike<{ error: unknown }>) => {
    const { error } = await run()
    told(error)
    return !error
  }
  page = await partOf(Production, {
    m: {
      change,
      busy: false,
      certificate: { open: certificate },
      zone: 'FREE_ZONE',
      data: zoneData(server.db as unknown as Db, 'FREE_ZONE'),
    } as unknown as Zones,
  })
}
const window_ = () => page.at.querySelector('[role=dialog]')
const sent = (fn: string) => server.last(`rpc.${fn}`, 'call') as Record<string, unknown> | undefined
const reads = () => server.calls.filter(c => c.on === 'rpc.fn_zone_making').length

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T09:00:00Z') })
  for (const f of [told, certificate, downloadCsv]) f.mockClear()
})
afterEach(async () => {
  await page.leave()
  vi.useRealTimers()
})

describe('the lists', () => {
  it('says why nothing can be read, and never that there is nothing', async () => {
    await show({ error: { message: 'Not allowed' } })
    expect(page.text()).toContain('Not allowed')
    expect(page.text()).not.toContain('No production orders yet')
  })
  it('says that there is nothing', async () => {
    await show({})
    for (const said of [
      'No production orders yet.',
      'There are no goods in custody',
      'No goods without an import line',
    ])
      expect(page.text()).toContain(said)
    expect(page.at.querySelectorAll('button:disabled')).toHaveLength(2)
    expect(page.text()).not.toContain('PAPERS OF LOCAL MATERIAL')
  })
  it('shows orders, places, goods and papers, and gives the last two lists as files', async () => {
    await show({ orders: [order], lots: [lot], goods: [thread], outside: [paper] })
    for (const said of ['PO-1', 'Shirt', '2026-12-01 – …', 'YARN', 'THREAD', 'INV-5', 'Local material came in'])
      expect(page.text()).toContain(said)
    expect(page.text()).not.toContain('A store below 0')
    const files = [...page.at.querySelectorAll('button')].filter(b => b.textContent === 'DOWNLOAD')
    for (const b of files) await act(async () => b.click())
    expect(downloadCsv.mock.calls.map(([name, rows]) => [name, rows[0].CODE])).toEqual([
      ['zone-places', 'YARN'],
      ['zone-goods', 'THREAD'],
    ])
  })
  it('warns of a store below 0', async () => {
    await show({ lots: [{ ...lot, in_store: -3 }] })
    expect(page.text()).toContain('A store below 0 means that a movement is missing')
  })
  it('takes a paper back with a reason; one that was taken back has no button', async () => {
    await show({ outside: [paper] })
    await page.press('TAKE BACK')
    expect(page.button('TAKE BACK')?.disabled).toBe(true)
    await page.type('Wrong paper', '[aria-label=Reason]')
    await page.press('TAKE BACK')
    expect(sent('fn_zone_move_undo')).toEqual({ p_move: 9, p_reason: 'Wrong paper' })
    expect(reads()).toBe(2)
    await page.leave()
    await show({
      outside: [
        { ...paper, undone: true },
        { ...paper, id: 10, reverses_id: 9, reason: 'Wrong paper' },
      ],
    })
    expect(page.button('TAKE BACK')).toBeUndefined()
    expect(page.text()).toContain('-30')
  })
})

describe('a part of an order', () => {
  it('is delivered with a suggested share of the material that can be changed', async () => {
    await show({ orders: [order] })
    await page.press('SHOW')
    expect(page.text()).toContain('Delivered in parts:')
    expect(page.button('DELIVER PART')?.disabled).toBe(true)
    await page.fill('QUANTITY IN THIS PART', '40')
    await page.type('4', 'label input[type=number]')
    await page.press('DELIVER PART')
    expect(sent('fn_zone_order_part')).toEqual({
      p: {
        ...{ id: 'o1', produced: '40', day: '2026-12-24' },
        materials: [
          { item_code: 'YARN', lot_no: 'L1', qty: '4' },
          { item_code: 'BOX', lot_no: null, qty: '2.5' },
        ],
      },
    })
    expect(page.box('QUANTITY IN THIS PART').value).toBe('')
  })
  it('keeps what was typed when it is refused', async () => {
    await show({ orders: [order] }, { 'rpc.fn_zone_order_part': { error: { message: 'Finish the order instead.' } } })
    await page.press('SHOW')
    await page.fill('QUANTITY IN THIS PART', '80')
    await page.press('DELIVER PART')
    expect(page.box('QUANTITY IN THIS PART').value).toBe('80')
  })
  it('is not offered inside a part, nor without material in work', async () => {
    await show({ orders: [{ ...order, part_of: 'o0', in_parts: 0 }] })
    await page.press('SHOW')
    expect(page.button('DELIVER PART')).toBeUndefined()
    await page.leave()
    await show({ orders: [{ ...order, materials: [] }] })
    await page.press('SHOW')
    expect(page.button('DELIVER PART')).toBeUndefined()
  })
})

describe('an open order', () => {
  it('compares the material with the bill of material', async () => {
    await show({ orders: [order] })
    await page.press('SHOW')
    const rows = [...(window_()?.querySelectorAll('table')[0]?.querySelectorAll('tbody tr') ?? [])]
    expect(rows.map(r => [...r.querySelectorAll('td')].slice(1).map(td => td.textContent))).toEqual([
      ['10', '8', '2'],
      ['5', '—', '—'],
    ])
  })
  it('takes goods from the store of its zone into work', async () => {
    await show({ orders: [order], lots: [lot, { ...lot, lot_no: 'L9', regime: 'ECONOMIC_ZONE' }], goods: [thread] })
    await page.press('SHOW')
    const choices = [...page.box('GOODS').querySelectorAll('option')].map(o => o.textContent)
    expect(choices.join()).toContain('YARN · L1 · 8 KGM')
    expect(choices.join()).toContain('THREAD · 25 KGM')
    expect(choices.join()).not.toContain('L9')
    expect(page.button('ADD MOVEMENT')?.disabled).toBe(true)
    await page.fill('GOODS', 'YARN|L1')
    await page.fill('QUANTITY', '3')
    await page.fill('DAY', '2026-12-05')
    await page.press('ADD MOVEMENT')
    const p = { order_id: 'o1', kind: 'ISSUE', moved_on: '2026-12-05', qty: '3', item_code: 'YARN', lot_no: 'L1' }
    expect(sent('fn_zone_move_save')).toEqual({ p })
    expect(page.box('QUANTITY').value).toBe('')
  })
  it('keeps what was typed when the movement is refused', async () => {
    await show({ orders: [order] }, { 'rpc.fn_zone_move_save': { error: { message: 'Too much' } } })
    await page.press('SHOW')
    await page.fill('WHAT HAPPENED', 'RETURN')
    await page.fill('GOODS', 'BOX|')
    await page.fill('QUANTITY', '90')
    await page.press('ADD MOVEMENT')
    expect(told).toHaveBeenCalledWith({ message: 'Too much' })
    expect(page.box('QUANTITY').value).toBe('90')
    expect(reads()).toBe(1)
  })
  it('says that there is nothing to choose, and looks a by-product up', async () => {
    await show({ orders: [{ ...order, materials: [], expected: [], moves: [], recipe_version: null }] })
    await page.press('SHOW')
    for (const said of ['No material yet.', 'no approved bill of material', 'Nothing to choose'])
      expect(window_()?.textContent).toContain(said)
    expect(window_()?.textContent).not.toContain('MOVEMENTS')
    await page.fill('WHAT HAPPENED', 'BYPRODUCT')
    expect(page.box('GOODS').getAttribute('placeholder')).toBe('Code or name')
  })
  it('is finished with the quantity made', async () => {
    await show({ orders: [order] })
    await page.press('SHOW')
    expect(page.button('FINISH ORDER')?.disabled).toBe(true)
    await page.fill('QUANTITY MADE', '96')
    await page.fill('LAST DAY', '2026-12-20')
    await page.press('FINISH ORDER')
    expect(sent('fn_zone_order_step')).toEqual({ p: { id: 'o1', action: 'FINISH', produced: '96', day: '2026-12-20' } })
  })
  it('is changed in its own window', async () => {
    await show({ orders: [order] })
    await page.press('SHOW')
    await page.press('EDIT')
    expect(window_()?.textContent).toContain('EDIT PRODUCTION ORDER')
    await page.fill('PLANNED QUANTITY', '120')
    await page.fill('NOTE', 'Second shift')
    await page.press('SAVE')
    const p = { id: 'o1', order_no: 'PO-1', regime: 'FREE_ZONE', item_code: 'SHIRT', started_on: '2026-12-01' }
    expect(sent('fn_zone_order_save')).toEqual({ p: { ...p, planned: '120', note: 'Second shift' } })
    expect(window_()).toBeNull()
  })
})

describe('an order that has ended', () => {
  const done = { ...order, status: 'FINISHED', produced: 96, finished_on: '2026-12-20', reason: 'Late yarn' } as Order
  it('gives a certificate with its material, and can be opened again', async () => {
    await show({ orders: [done] })
    await page.press('SHOW')
    expect(window_()?.textContent).toContain('96 / 100 EA · 2026-12-01 – 2026-12-20 · Late yarn')
    for (const gone of ['NEW MOVEMENT', 'FINISH THE ORDER', 'TAKE BACK'])
      expect(window_()?.textContent).not.toContain(gone)
    await page.press('OPEN AGAIN')
    await page.type('Two more', '[aria-label=Reason]')
    await page.press('OPEN AGAIN')
    expect(sent('fn_zone_order_step')).toEqual({ p: { id: 'o1', action: 'BACK', note: 'Two more' } })
    await page.press('NEW CERTIFICATE')
    expect(window_()).toBeNull()
    expect(certificate.mock.calls[0][0]).toMatchObject({ item_code: 'SHIRT', production_ref: 'PO-1' })
  })
  it('has no steps once it is cancelled', async () => {
    await show({ orders: [{ ...order, status: 'CANCELLED' }] })
    await page.press('SHOW')
    for (const name of ['EDIT', 'CANCEL ORDER', 'OPEN AGAIN', 'NEW CERTIFICATE'])
      expect(page.button(name)).toBeUndefined()
  })
})

it('writes down local material that came in', async () => {
  await show({})
  await page.press('+ IN OR OUT')
  await page.fill('WHAT HAPPENED', 'OUT')
  await page.fill('QUANTITY', '4')
  await page.fill('DAY', '2026-12-03')
  await page.fill('NUMBER OF THE PAPER', 'D-1')
  await page.press('SAVE')
  const p = { kind: 'OUT', regime: 'FREE_ZONE', item_code: '', qty: '4', moved_on: '2026-12-03', reference: 'D-1' }
  expect(sent('fn_zone_move_save')).toEqual({ p })
})

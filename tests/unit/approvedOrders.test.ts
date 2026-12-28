// @vitest-environment jsdom
// Release 36 as a person uses it: the lines of approved orders, differences, connected systems, and the goods of a shipment.
import { act, createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, router } = vi.hoisted(() => ({
  client: { db: {} as object },
  router: { push: vi.fn(), refresh: vi.fn(), page: 0 },
}))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => `/x/${router.page}` }))
import { useOrderTabs } from '@/features/orders/components/approved/OrderTabs'
import { Connections } from '@/features/orders/components/approved/Connections'
import { Differences } from '@/features/orders/components/approved/Differences'
import { OrderQuantities } from '@/features/orders/components/OrderQuantities'
import type { Goods } from '@/features/shipments/detail'
import GoodsCard from '@/features/shipments/components/detail/GoodsCard'
import '@/features/shipments/components/detail/GoodsWindows' // loaded before the first press
import { nextOf, openOf, qty, whyOf, type GoodsLine } from '@/features/shipments/goods'

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<never>>>
afterEach(async () => {
  await page?.leave()
  vi.clearAllMocks()
})
const NO = { error: { message: 'Not allowed' } }
const open = async (part: unknown, props: object, answers: Record<string, unknown>) => {
  server = fakeDb(answers)
  client.db = server.db
  router.page++ // each test opens a page of its own, where every card is still closed
  page = (await partOf(part as never, props as never)) as never
  await soon()
}
const soon = () => act(async () => new Promise(done => setTimeout(done, 50)))
/** A part that is loaded when it is needed takes as long as the computer needs for it. */
const comes = async (words: string) => {
  for (let i = 0; i < 100 && !page.text().includes(words); i++) await soon()
  expect(page.text()).toContain(words)
}
/** The tab with this number behind its name */
const tab = (n: string) => {
  const all = [...page.at.querySelectorAll('button')].filter(b => b.textContent?.trim().endsWith(` ${n}`))
  return act(async () => all[0].click())
}
const sent = (fn: string) => (server.last(`rpc.${fn}`, 'call') as { p: Record<string, unknown> })?.p

const approval = {
  ...{ version: 1, origin: 'RECORDED', source: null, on: '2026-12-02', by: 'Mona', ref: 'A-1' },
  checked: { result: 'CONFIRMED', evidence: 'Screen', by: 'Omar', on: '2026-12-03' },
}
const LINE = {
  ...{ id: 'l1', order_id: 'o1', order_no: 'PO-1', order_date: '2026-12-01', line_no: 1, item_code: 'YARN' },
  ...{ description: 'Cotton', uom: 'KG', party: 'v1', party_name: 'Delta', incoterm: 'CIF', approved: 1000 },
  ...{
    allocated: 600,
    fulfilled: 200,
    available: 400,
    why: null as string | null,
    approval: approval as object | null,
  },
}
const QUEUE = { kind: 'PO', manager: true, total: 250, counts: { READY: 250, BLOCKED: 2, DONE: 0 }, lines: [LINE] }

/** The tabs of an order page without its list of orders */
const TabsOf = (p: { kind: 'PO' | 'SO'; isManager: boolean; wanted: string }) => {
  const { row, body } = useOrderTabs({ ...p, flash: vi.fn() })
  return createElement('div', null, row, body ?? 'the list of orders')
}
const PO = { kind: 'PO', isManager: true, wanted: 'lines' }

describe('the lines of orders', () => {
  it('stand in tabs of the order pages, and a link opens the tab it names', async () => {
    await open(TabsOf, { ...PO, wanted: 'nothing' }, { 'rpc.fn_order_queue': QUEUE })
    expect(page.text()).toContain('the list of orders')
    await page.press('MATERIAL TO BRING IN')
    await comes('PO-1 / 1')
    expect(window.location.search).toBe('?tab=lines')
    await page.press('ORDERS')
    expect(window.location.search).toBe('')
    await page.leave()
    await open(TabsOf, { ...PO, kind: 'SO' }, { 'rpc.fn_order_queue': QUEUE })
    expect(sent('fn_order_queue')).toMatchObject({ kind: 'SO' })
    expect(page.text()).toContain('CONNECTED SYSTEMS')
    expect(page.text()).not.toContain('MACHINERY, TOOLS AND SAMPLES')
  })
  it('shows what is free with its approval, and takes the ticked lines to a new shipment', async () => {
    await open(TabsOf, PO, { 'rpc.fn_order_queue': QUEUE })
    await comes('PO-1 / 1 · YARN · Cotton')
    expect(page.text()).toContain('Compared with the ERP by Omar · 2026-12-03')
    expect(page.text()).toContain('400 KG')
    expect(page.button('START A SHIPMENT')?.disabled).toBe(true)
    const tick = (page.at as HTMLElement).querySelector('td input[type=checkbox]') as HTMLInputElement
    await act(async () => tick.click())
    await page.press('START A SHIPMENT')
    expect(router.push).toHaveBeenCalledWith('/shipments/new?kind=PO&lines=l1')
    await act(async () => tick.click())
    expect(page.button('START A SHIPMENT')?.disabled).toBe(true)
  })
  it('starts no shipment with the goods of two vendors', async () => {
    const lines = [LINE, { ...LINE, id: 'l2', order_no: 'PO-2', party: 'v2', party_name: 'Nile Dyes' }]
    await open(TabsOf, PO, { 'rpc.fn_order_queue': { ...QUEUE, total: 2, lines } })
    const ticks = [...(page.at as HTMLElement).querySelectorAll<HTMLInputElement>('td input[type=checkbox]')]
    for (const t of ticks) await act(async () => t.click())
    expect(page.button('START A SHIPMENT')?.disabled).toBe(true)
    expect(page.text()).toContain('A shipping request has goods of one vendor only')
    await act(async () => ticks[1].click())
    expect(page.button('START A SHIPMENT')?.disabled).toBe(false)
  })
  it('turns pages, searches, and says why a line may not go', async () => {
    const refused = { ...approval, checked: { ...approval.checked, result: 'REFUSED' } }
    const lines = [
      { ...LINE, why: 'APPROVAL_REFUSED', approval: refused },
      { ...LINE, id: 'l2', why: 'APPROVAL_NONE', approval: null },
    ]
    await open(TabsOf, { ...PO, isManager: false }, { 'rpc.fn_order_queue': QUEUE })
    expect(page.text()).not.toContain('CONNECTED SYSTEMS')
    await page.press('NEXT')
    await soon()
    expect(sent('fn_order_queue')).toMatchObject({ page: 2, show: 'READY', kind: 'PO' })
    expect(page.text()).toContain('101–200 / 250')
    await page.press('PREVIOUS')
    server.answers['rpc.fn_order_queue'] = { ...QUEUE, total: 2, lines }
    await tab('2')
    await soon()
    expect(page.text()).toContain('The approval did not pass the check')
    expect(page.text()).toContain('The order has no approval yet')
    expect(page.text()).toContain('Refused by')
    expect(page.at.querySelector('td input[type=checkbox]')).toBeNull()
    server.answers['rpc.fn_order_queue'] = { ...QUEUE, total: 0, lines: [] }
    await page.type('silk', 'input[type=search]')
    await act(async () => new Promise(done => setTimeout(done, 320)))
    expect(sent('fn_order_queue')).toMatchObject({ search: 'silk', page: 1 })
    expect(page.text()).toContain('No lines here.')
    server.answers['rpc.fn_order_queue'] = NO
    await page.type('wool', 'input[type=search]')
    await act(async () => new Promise(done => setTimeout(done, 320)))
    expect(page.text()).toContain('Not allowed')
  })
  it('shows every version of an order with its terms', async () => {
    const terms = { currency: 'USD', lines: [{ line_no: 1, item_code: 'YARN', uom: 'KG', qty: 1000, unit_price: 2.5 }] }
    const v = { ...approval, id: 2, status: 'APPROVED', revision: 0, at: '2026-12-02T10:00:00Z', recorded_by: 'Sara' }
    const versions = [
      { ...v, terms },
      { ...v, id: 1, status: 'WITHDRAWN', checked: { ...approval.checked, result: 'REFUSED' }, terms: null },
    ]
    await open(TabsOf, PO, { 'rpc.fn_order_queue': QUEUE, 'rpc.fn_order_versions': versions })
    await page.press('VERSIONS')
    await soon()
    expect(page.text()).toContain('2.5 USD')
    expect(page.text()).toContain('Withdrawn')
    await page.press('CLOSE')
    expect(page.text()).not.toContain('2.5 USD')
  })
  it('lists the differences, or says that there are none', async () => {
    const hold = { code: 'TOO_MUCH', order_no: 'PO-1', line_no: 1, detail: '400' }
    const s = { id: 's1', reference: 'S-1', left: false, holds: [hold] }
    const left = {
      shipment: 's3',
      reference: 'S-3',
      qty: 40,
      on: '2026-12-20',
      why: 'cancelled',
      note: 'Gone',
      by: 'Ali',
    }
    const all = {
      from_day: '2026-12-26',
      held: [s, { ...s, id: 's2', reference: 'S-2', left: true, holds: [{ ...hold, code: 'NO_GOODS', detail: null }] }],
      declared: [{ id: 'd1', declaration_no: 'D-1', direction: 'IMPORT', on: null }],
      left_under_hold: [left, { ...left, note: null, by: null }],
    }
    await open(Differences, {}, { 'rpc.fn_order_differences': all })
    for (const text of ['+400', 'Left already', 'S-3', 'D-1', 'The shipment has no goods of its order'])
      expect(page.text()).toContain(text)
    await page.leave()
    await open(
      Differences,
      {},
      { 'rpc.fn_order_differences': { from_day: 'x', held: [], declared: [], left_under_hold: [] } },
    )
    expect(page.text()).toContain('Every shipment fits its orders.')
    await page.leave()
    await open(Differences, {}, { 'rpc.fn_order_differences': NO })
    expect(page.text()).toContain('Not allowed')
  })
})

describe('the connected systems', () => {
  const source = {
    id: 'c1',
    name: 'ERP',
    kinds: ['PO'],
    key_end: 'ab12',
    since: '2026-12-01',
    closed: null,
    last: null,
  }
  const message = {
    id: 1,
    at: '2026-12-02T10:11:12Z',
    source: 'ERP',
    kind: 'PO',
    order_no: '45',
    revision: '2',
    tries: 1,
  }
  const home = {
    sources: [source, { ...source, id: 'c2', closed: '2026-12-05', last: '2026-12-04T09:00:00Z' }],
    messages: [
      { ...message, result: 'REFUSED', reason: 'STALE', said: 'version 3 is here already' },
      { ...message, id: 2, source: null, result: 'ACCEPTED', reason: null, said: null },
    ],
  }
  it('connects one and shows its key once', async () => {
    const flash = vi.fn()
    const answers = { 'rpc.fn_order_sources': home, 'rpc.fn_order_source_save': { id: 'c3', key: 'ord_secret' } }
    await open(Connections, { flash }, answers)
    expect(page.text()).toContain('version 3 is here already')
    await page.press('+ CONNECT AN ERP')
    await page.fill('NAME OF THE SYSTEM', ' Odoo ')
    await page.press('It sends sales orders')
    await page.press('SAVE')
    expect(sent('fn_order_source_save')).toEqual({ name: 'Odoo', kinds: ['PO'] })
    expect(page.text()).toContain('ord_secret')
    await page.press('CLOSE')
    expect(page.text()).not.toContain('ord_secret')
  })
  it('closes one; a refusal is told', async () => {
    const flash = vi.fn()
    await open(Connections, { flash }, { 'rpc.fn_order_sources': home, 'rpc.fn_order_source_save': NO })
    await page.press('CLOSE THE CONNECTION')
    await page.press('SAVE')
    expect(sent('fn_order_source_save')).toEqual({ close: 'c1' })
    expect(flash).toHaveBeenCalledWith('Not allowed', false)
    await page.press('CANCEL')
    await page.leave()
    await open(Connections, { flash }, { 'rpc.fn_order_sources': { sources: [], messages: [] } })
    expect(page.text()).toContain('No system is connected.')
    await page.press('+ CONNECT AN ERP')
    await page.press('It sends purchase orders')
    await page.press('It sends sales orders')
    await page.press('CANCEL')
  })
})

describe('the goods of a shipment', () => {
  const event = {
    ...{ id: 5, kind: 'PICKED', qty: 60, on: '2026-12-20', lot_no: null, reference: null, note: null },
    ...{ under_hold: 'x', by: 'Ali', taken_back: null },
  }
  const sold = {
    ...{ id: 'x1', line_id: 'l1', order_no: 'SO-1', line_no: 1, item_code: 'SHIRT', description: null, uom: 'PCS' },
    ...{ qty: 100, picked: 60, packed: 60, dispatched: 40, delivered: 40, returned: 0 },
    events: [event, { ...event, id: 6, taken_back: 'Wrong', under_hold: null }],
  } as GoodsLine
  const hold = { code: 'ORDER_CANCELLED', order_no: 'SO-1', line_no: 1, detail: null }
  const goods = { kind: 'SO', left: false, started: true, holds: [hold], lines: [sold] } as Goods
  const card = async (g: Goods | null, answers: Record<string, unknown> = {}) => {
    await open(GoodsCard, { shipmentId: 's1', goods: g }, answers)
    await page.unfold()
    await soon()
  }

  it('knows what is open of each step', () => {
    const all = ['PICKED', 'PACKED', 'DISPATCHED', 'DELIVERED', 'RETURNED'] as const
    expect(all.map(k => openOf(sold, k))).toEqual([40, 0, 20, 0, 40])
    expect(nextOf(sold)).toBe('PICKED')
    expect(nextOf({ ...sold, picked: 100, packed: 100, dispatched: 100, delivered: 100 })).toBe('RETURNED')
    expect([qty(null), qty(1234.5), whyOf('SOMETHING')]).toEqual(['—', '1,234.5', 'SOMETHING'])
  })
  it('says that the shipment is on hold and writes down that goods left all the same', async () => {
    await card(goods)
    expect(page.text()).toContain('This shipment is on hold')
    expect(page.text()).toContain('Left while the shipment was on hold')
    await page.press('WRITE DOWN A STEP')
    await page.fill('WHAT HAPPENED', 'DISPATCHED')
    await page.fill('QUANTITY', '20')
    await page.fill('NOTE', 'Truck had gone')
    await page.press('The goods have left already')
    await page.press('SAVE')
    expect(sent('fn_line_step_save')).toMatchObject({
      ...{ shipment_line_id: 'x1', kind: 'DISPATCHED', qty: '20', happened: true, note: 'Truck had gone' },
    })
    expect(sent('fn_line_step_save')).not.toHaveProperty('name')
    expect(router.refresh).toHaveBeenCalledTimes(1)
  })
  it('takes a step back with a reason; a refusal stays in the window', async () => {
    await card(goods, { 'rpc.fn_line_step_save': NO })
    await page.press('TAKE BACK')
    await page.fill('REASON', 'Counted twice')
    await page.press('SAVE')
    expect(sent('fn_line_step_save')).toEqual({ take_back: 5, note: 'Counted twice' })
    expect(page.text()).toContain('Not allowed')
    expect(router.refresh).not.toHaveBeenCalled()
    await page.press('CANCEL')
  })
  it('changes a quantity, and adds lines until one is refused', async () => {
    const free = (id: string) => ({ ...LINE, id, order_no: id })
    const queue = { ...QUEUE, total: 2, lines: [free('l8'), free('l9')] }
    let nth = 0
    const put = () => (++nth === 3 ? NO : null)
    const holds = [] as Goods['holds']
    await card({ ...goods, kind: 'PO', holds }, { 'rpc.fn_order_queue': queue, 'rpc.fn_order_ship': put })
    await page.press('QUANTITY')
    await page.fill('QUANTITY', '70')
    await page.press('SAVE')
    expect(server.last('rpc.fn_order_ship', 'call')).toEqual({ p_line: 'l1', p_shipment: 's1', p_qty: 70 })
    await page.press('+ ADD GOODS')
    await soon()
    await page.press('ADD')
    await page.press('ADD')
    await page.press('SAVE')
    expect(server.last('rpc.fn_order_ship', 'call')).toEqual({ p_line: 'l9', p_shipment: 's1', p_qty: 400 })
    expect(page.text()).toContain('Not allowed')
    expect(page.at.querySelectorAll('input[aria-label=QUANTITY]')).toHaveLength(1)
    await page.press('SAVE')
    expect(page.at.querySelectorAll('input[aria-label=QUANTITY]')).toHaveLength(0)
  })
  it('is empty before goods are added, and is not there where no orders are', async () => {
    await card({ ...goods, left: true, lines: [] })
    expect(page.text()).toContain('The goods left, and there is a difference to the orders')
    expect(page.text()).toContain('No goods yet')
    await page.leave()
    await card(null)
    expect(page.text()).toBe('')
  })
})

it('a sales order shows where each unit is', async () => {
  const places = { ordered: 100, cancelled: 0, open: 40, reserved: 0, allocated: 10, picked: 5, packed: 5 }
  const more = { on_the_way: 10, delivered: 25, returned: 5, done: 0, exported: null, billed: 30 }
  const line = { ...places, ...more, id: 'l1', line_no: 1, item_code: 'SHIRT', description: 'Blue', uom: 'PCS' }
  const shipments = [{ id: 's1', reference: 'S-1', status: 'PENDING', qty: 60 }]
  const lines = [
    { ...line, shipments },
    { ...line, id: 'l2', shipments: [] },
  ]
  server = fakeDb({ 'rpc.fn_order_progress': { kind: 'SO', order_no: 'SO-1', open: true, lines, shipments: [] } })
  const props = { db: server.db, order: 'o1', flash: vi.fn(), close: vi.fn() }
  page = (await partOf(OrderQuantities as never, props as never)) as never
  expect(page.text()).toContain('COMPLETED BEFORE')
  expect([...page.at.querySelectorAll('td')].slice(1, 5).map(td => td.textContent)).toEqual(['100', '0', '40', '0'])
  expect(page.at.querySelector('td a')?.getAttribute('href')).toBe('/shipments/s1')
})

// @vitest-environment jsdom
// The page SHIPMENTS: a tab for each status, and shipments that open on what has to be done.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { ShipmentBoard } from '@/features/shipments/list'
import {
  datesOf,
  isMoving,
  modeBeside,
  pagesOf,
  tabsOf,
  waitsFor,
  type Board,
  type BoardRow,
} from '@/features/shipments/lib/board'
import { fakeDb, type Call } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown, refresh: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: now.refresh }),
  usePathname: () => '/shipments',
}))

const row = (n: number, more: Partial<BoardRow> = {}): BoardRow => ({
  ...{ id: `s${n}`, ref: `NIL-FIN-OFCL-000${n}`, equipment: null, module: 'FIN', mot: 'OFCL', party: `Vendor ${n}` },
  ...{ shipper: `Vendor ${n}`, consignee: 'Nile Trading' },
  country: 'CN',
  ...{ by_party: false, request: false, about: null, created: '2026-12-01T10:00:00Z', closed: null, late: false },
  ...{ due: null, pol: 'CNSHA', pod: 'EGALY', missing: null, orders: ['PO-1'], etd: null, atd: null, eta: null },
  ...{ ata: null, booking: null, done: 1, all: 7, steps: [] },
  ...more,
})
const board = (tab: string, rows: BoardRow[], more: Partial<Board> = {}): Board => ({
  ...{ tab, rows, size: 25, tabs: [{ key: tab, n: rows.length, late: rows.filter(r => r.late).length }] },
  ...more,
})
const step = (more: object = {}) => ({
  ...{ id: 'q1', name: 'On the way', status: 'PENDING', due: '2026-12-10T10:00:00Z', may: true },
  ...more,
})
const DETAIL = {
  ...{ shipment_step_id: 'q1', status: 'PENDING', due_at: null, started_at: null, completed_at: null, notes: null },
  ...{ step_id: 't1', step_name: 'On the way', step_description: null, phase_name: 'Transport', can_act: true },
  ...{ process_name: 'Import', shipment_reference: 'NIL-FIN-OFCL-0001', customer_company: 'Nile', departments: null },
}
let calls: ReturnType<typeof fakeDb>
const db = (answers: Record<string, unknown> = {}) => {
  calls = fakeDb(answers)
  now.db = calls.db
}
const asked = () =>
  calls.calls.filter((c: Call) => c.on === 'rpc.fn_shipment_board').map(c => c.value as Record<string, unknown>)
const settle = (ms = 20) => act(async () => void (await new Promise(r => setTimeout(r, ms))))
const show = (first: Board, more: object = {}) =>
  partOf(ShipmentBoard, { first, shared: [], toShip: null, wanted: '', whole: true, ...more })
const line = (p: { at: Element }) => p.at.querySelector<HTMLButtonElement>('button[aria-expanded]')!
/** Opens the cards of the opened shipment: every card starts closed. Another line would close this one. */
const cards = async (p: { at: Element }) => {
  const next = () =>
    p.at.querySelector<HTMLButtonElement>('button[aria-expanded=false]:not(.byk-ship-line)') ??
    [...p.at.querySelectorAll('button')].find(b => b.textContent === 'EXPAND')
  for (let b = next(); b; b = next()) await act(async () => b!.click())
}
const openIt = async (p: { at: Element }) => {
  await act(async () => line(p).click())
  await vi.waitFor(async () => {
    await settle()
    expect(p.at.textContent).not.toContain('LOADING…')
    await cards(p)
  })
}
beforeEach(() => {
  db()
  window.history.replaceState(null, '', '/shipments')
})

it('has the orders and the nine tabs in the order of the work, then own phases, and what is shared last', () => {
  const counts = [
    { key: 'QUALITY', n: 2, late: 1 },
    { key: 'CUSTOMS', n: 4, late: 0 },
    { key: 'JOURNEY', n: 3, late: 0 },
  ]
  expect(tabsOf(counts, 0, 6).map(t => `${t.nr ?? ''}_${t.label} ${t.n}`)).toEqual([
    ...['0_ORDERS 6', '1_TRIGGER 0', '2_PLANNING 0', '3_SHIPMENT 0', '4_JOURNEY 3', '5_Arrived 0', '6_Customs 4'],
    ...['7_DELIVERED 0', '8_ON HOLD 0', '9_CANCELLED 0', '_QUALITY 2'],
  ])
  expect(tabsOf([], 3, 0).at(-1)).toMatchObject({ label: 'SHARED WITH US', n: 3 })
  const moving = ['TRIGGER', 'PLANNING', 'SHIPMENT', 'CUSTOMS', 'QUALITY', 'ON_HOLD', 'DELIVERED', 'CANCELLED'].filter(
    isMoving,
  )
  expect(moving).toEqual(['SHIPMENT', 'CUSTOMS', 'QUALITY'])
  expect(pagesOf(board('ORDER', [], { tabs: [{ key: 'ORDER', n: 51, late: 0 }] }))).toBe(3)
  expect(pagesOf(board('ORDER', [], { tabs: [] }))).toBe(1)
})

it('shows the real date of the way, else the planned one', () => {
  const at = '2026-12-05T10:00:00Z'
  expect(datesOf(row(1, { etd: at, atd: at, eta: at })).map(d => d[0])).toEqual(['DEPARTED', 'ARRIVAL PLANNED'])
  expect(datesOf(row(1, { etd: at, ata: at })).map(d => d[0])).toEqual(['DEPARTURE PLANNED', 'ARRIVED'])
  expect(datesOf(row(1))).toEqual([])
})

it('another tab shows its shipments, and stands in the address', async () => {
  db({ 'rpc.fn_shipment_board': board('JOURNEY', [row(2)]) })
  const p = await show(board('ORDER', [row(1, { late: true, due: '2026-12-02T10:00:00Z', steps: [step()] })]))
  expect(p.text()).toContain('1 LATE')
  await p.press('4_JOURNEY0')
  await settle()
  expect(p.text()).toContain('NIL-FIN-OFCL-0002')
  expect(p.text()).not.toContain('NIL-FIN-OFCL-0001')
  expect(asked()[0]).toMatchObject({ p_tab: 'JOURNEY', p_page: 1 })
  expect(window.location.search).toBe('?tab=JOURNEY')
})

it('opens on the flow that the menu asked for, and a click on another flow stands in the address', async () => {
  db({ 'rpc.fn_shipment_board': board('ORDER', [row(2)]) })
  const p = await show(board('ORDER', [row(1)]), { module: 'FIN' })
  await p.press('FOU')
  await settle()
  expect(asked()[0]).toMatchObject({ p_module: 'FOU' })
  expect(window.location.search).toBe('?tab=ORDER&module=FOU')
})

it('filters by mode of transport beside the flow, and drops a mode that does not fit another flow', async () => {
  db({ 'rpc.fn_shipment_board': board('ORDER', [row(2)]) })
  const p = await show(board('ORDER', [row(1)]), { module: 'FIN', mot: 'APAX' })
  const buttons = () =>
    [...p.at.querySelectorAll('[role=group][aria-label=MOT] button')].map(b => b.textContent).join(' ')
  const pressed = () => p.at.querySelector('[aria-label=MOT] [aria-pressed=true]')?.textContent
  expect([buttons(), pressed()]).toEqual(['ALL OFCL OLCL OCNS APAX ACAO FEXP IFTL ILTL IGRP', 'APAX'])
  await p.press('OFCL')
  await settle()
  expect(window.location.search).toBe('?tab=ORDER&module=FIN&mot=OFCL')
  await p.press('FOU')
  await settle()
  await p.press('LIN')
  await settle()
  expect([buttons(), pressed()]).toEqual(['ALL DOMT DEXP', 'ALL'])
  expect(window.location.search).toBe('?tab=ORDER&module=LIN')
  await p.press('DOMT')
  await settle()
  await p.press('4_JOURNEY0')
  await settle()
  expect(window.location.search).toBe('?tab=JOURNEY&module=LIN&mot=DOMT')
  expect(asked().map(a => [a.p_module, a.p_mot])).toEqual([
    ['FIN', 'OFCL'],
    ['FOU', 'OFCL'],
    ['LIN', undefined],
    ['LIN', 'DOMT'],
    ['LIN', 'DOMT'],
  ])
  await p.press('0_ORDERS0')
  expect(buttons()).toBe('')
  expect([modeBeside('', 'DEXP'), modeBeside('FIN', 'DEXP'), modeBeside('', 'x')]).toEqual(['DEXP', '', ''])
  await p.leave()
})

it('filters by module and search, and turns the pages', async () => {
  const many = board('ORDER', [row(1)], { tabs: [{ key: 'ORDER', n: 30, late: 0 }] })
  db({ 'rpc.fn_shipment_board': many })
  const p = await show(many)
  await p.press('NEXT')
  await settle()
  await p.press('FIN')
  await settle()
  await p.type('PO-1', 'input[type=search]')
  await settle(350)
  expect(asked().map(a => [a.p_module, a.p_search, a.p_page])).toEqual([
    [undefined, undefined, 2],
    ['FIN', undefined, 1],
    ['FIN', 'PO-1', 1],
  ])
})

it('says why there is no answer, and never that there are no shipments', async () => {
  db({ 'rpc.fn_shipment_board': { error: { message: 'No connection' } } })
  const p = await show(board('ORDER', [row(1)]))
  await p.press('5_Arrived0')
  await settle()
  expect(p.at.querySelector('[role=alert]')?.textContent).toContain('No connection')
  expect(p.text()).not.toContain('NO SHIPMENTS WITH THIS STATUS')
  expect((await show(board('ORDER', []))).text()).toContain('NO SHIPMENTS WITH THIS STATUS')
})

it('a shipment opens on its step; done, it leaves the tab', async () => {
  db({ 'rpc.fn_shipment_step_detail': [DETAIL], 'rpc.fn_shipment_board': board('TRANSPORT', []) })
  const p = await show(board('TRANSPORT', [row(1, { steps: [step()], orders: ['PO-7'] })]))
  await openIt(p)
  await vi.waitFor(async () => {
    await settle()
    await cards(p)
    expect(p.text()).toContain('MARK COMPLETED')
  })
  expect(p.text()).toMatch(/CNSHA → EGALY.*1 \/ 7.*PO-7/)
  await p.press('MARK COMPLETED')
  await settle()
  expect(calls.last('rpc.fn_set_my_step_status', 'call')).toMatchObject({ p_ss: 'q1', p_status: 'COMPLETED' })
  expect(p.text()).toContain('It went on to its next status')
  expect(p.text()).toContain('NO SHIPMENTS WITH THIS STATUS')
})

it('a shipment without a process of its own says where its journey stands', () => {
  const at = '2026-12-05T10:00:00Z'
  const said = (more: Partial<BoardRow>) => waitsFor(row(1, { all: 0, done: 0, booking: 'NONE', ...more }))
  expect(said({})).toBe('No booking is requested yet.')
  expect(said({ booking: 'ASKED' })).toBe('Waits for the service provider')
  expect(said({ booking: 'ANSWERED' })).toBe('The booking is confirmed')
  expect(said({ atd: at })).toBe('The goods left')
  expect(said({ atd: at, ata: at })).toBe('The goods arrived')
  expect(said({ steps: [step()] })).toBe('On the way')
  expect(waitsFor(row(1))).toBe('—')
})

it('a planned arrival at home has its hour, one from abroad only its day', () => {
  const planned = (module: string) =>
    datesOf(row(1, { module, etd: null, atd: null, ata: null, eta: '2026-12-02T09:15:00Z' }))[0][1]
  expect(planned('LIN')).toMatch(/\d:15/)
  expect(planned('LOU')).toMatch(/\d:15/)
  expect(planned('FIN')).not.toMatch(/:/)
})

it('it opens on the card THE JOURNEY, and says why when there is no answer', async () => {
  const none = { carrier: null, vessel: null, voyage: null, docs: null, gate: null, etd: null, eta: null }
  const journey = {
    ...{
      mode: 'SEA',
      load: 'OFCL',
      mot: 'OFCL',
      route: [],
      fields: {
        mode: 'SEA',
        show: ['carrier'],
        need: [],
        answer: [],
        bill: null,
        home: false,
        hours: ['docs', 'gate'],
      },
    },
    ...{ now: { ...none, atd: null, ata: null }, may: true, open: true, provider: 'North Lines', booking: null },
    ...{
      parties: [],
      acids: null,
      ucrd: null,
      lcn: null,
      steps: [],
      bills: [],
      bill_before: null,
      running: true,
      finished: false,
    },
  }
  const first = board('JOURNEY', [row(1, { all: 0, booking: 'NONE' })])
  db({ 'rpc.fn_shipment_booking': journey })
  const p = await show(first)
  await openIt(p)
  await vi.waitFor(async () => {
    await settle()
    await cards(p)
    expect(p.button('REQUEST A BOOKING')).toBeTruthy()
  })
  db({ 'rpc.fn_shipment_booking': { error: { message: 'No connection' } } })
  const other = await show(first)
  await openIt(other)
  await vi.waitFor(async () => {
    await settle()
    expect(other.at.querySelector('[role=alert]')?.textContent).toContain('No connection')
  })
})

it('a request opens on the card that it needs, and asks again after the page was read again', async () => {
  const wants = (missing: BoardRow['missing']) => board('PLANNING', [row(1, { request: true, missing })])
  const plan = {
    ...{ mot: null, origin: null, pol: null, pot: null, pod: null, pof: null, destination: null, truck: null },
    ...{ module: 'FIN', abroad: true, inbound: true, may: true, planned_at: null, planned_by: null, from: null },
    ...{ to: null, origins: [], destinations: [], routes: [] },
  }
  const load = { request: true, missing: null, may: true, load: null, shipment: null }
  db({
    ...{ 'rpc.fn_shipment_plan': plan, 'rpc.fn_shipment_load': load, 'rpc.fn_shipment_board': wants(null) },
  })
  const p = await show(wants('MOVEMENT'))
  expect(p.text()).toContain('Needs THE MOVEMENT')
  await openIt(p)
  await vi.waitFor(async () => {
    await settle()
    await cards(p)
    expect(p.button('PLAN THE ROUTE')).toBeTruthy()
  })
  await p.show({ first: wants('MOVEMENT'), shared: [], toShip: null, wanted: '', whole: true })
  await vi.waitFor(async () => {
    await settle()
    await cards(p)
    expect(p.text()).toContain('LOAD ON A SHIPMENT')
  })
  expect(p.text()).toContain('Ready to be loaded')
  db({ 'rpc.fn_shipment_plan': plan, 'rpc.fn_shipment_tender': { error: { message: 'No connection' } } })
  const other = await show(wants('TENDER'))
  await openIt(other)
  await vi.waitFor(async () => {
    await settle()
    expect(other.at.querySelector('[role=alert]')?.textContent).toContain('No connection')
  })
})

it('only managers open a whole request; the others plan all its parts under its line', async () => {
  const r = row(1, { request: true, missing: 'SERVICE' })
  const plan = {
    ...{
      may: true,
      module: 'FIN',
      abroad: true,
      mot: 'OFCL',
      truck: null,
      planned_at: '2026-12-02',
      planned_by: 'Mona',
    },
    ...{ origin: null, destination: null, pol: null, pot: null, pod: null, pof: null, party: null, incoterm: null },
    ...{ to: null, origins: [], destinations: [], routes: [] },
  }
  const services = {
    may: true,
    planned: true,
    inbound: true,
    mot: 'OFCL',
    at: null,
    chosen: [],
    services: [],
    terms: null,
  }
  db({ 'rpc.fn_shipment_plan': plan, 'rpc.fn_shipment_services': services })
  const p = await show(board('PLANNING', [r]), { whole: false, find: r.ref })
  // the number of the address stands in the search and its line is open
  expect(p.at.querySelector<HTMLInputElement>('input[type=search]')!.value).toBe(r.ref)
  expect(line(p).getAttribute('aria-expanded')).toBe('true')
  await vi.waitFor(async () => {
    await settle()
    expect(p.text()).toContain('THE SERVICE')
  })
  expect(p.text()).not.toContain('OPEN THE WHOLE REQUEST')
  // every part starts closed; the one that waits and the ones before it can be changed
  expect([p.button('CHANGE THE ROUTE'), p.button('CHOOSE THE SERVICES')].some(Boolean)).toBe(false)
  await cards(p)
  expect(p.button('CHOOSE THE SERVICES')).toBeTruthy()
  expect(p.button('CHANGE THE ROUTE')).toBeTruthy()
  expect(calls.calls.some((c: Call) => c.on === 'rpc.fn_shipment_tender')).toBe(false)
  const manager = await show(board('PLANNING', [r]), { find: r.ref })
  expect(manager.text()).toContain('OPEN THE WHOLE REQUEST')
  const loaded = await show(board('SHIPMENT', [row(2)]), { whole: false })
  await openIt(loaded)
  expect(loaded.text()).toContain('OPEN THE WHOLE SHIPMENT')
})

it('shows the country, and the orders with their goods above the card to work on', async () => {
  const goods = { names: null, hs: '520811', uom: 'KGM', ordered: 900, qty: 600, kg: null, m3: null }
  const cotton = { ...goods, id: 'l1', line_no: 1, item_code: 'COT', description: 'Cotton' }
  const order = { date: '2026-11-20', incoterm: 'FOB', notes: 'Two lots', cancelled: false }
  db({
    'rpc.fn_shipment_order_details': [
      { ...order, id: 'o1', no: 'PO-1', lines: [cotton, { ...cotton, id: 'l2', item_code: 'ZIP', kg: 40, m3: 0.5 }] },
      { ...order, id: 'o2', no: 'PO-2', incoterm: null, notes: null, cancelled: true, lines: [] },
    ],
  })
  const p = await show(board('ON_HOLD', [row(1, { orders: ['PO-1', 'PO-2'] }), row(2, { party: null, country: null })]))
  expect(p.text()).toContain('Vendor 1 · China')
  await openIt(p)
  await vi.waitFor(async () => {
    await settle()
    await cards(p)
    expect(p.text()).toContain('COT · Cotton')
  })
  for (const said of ['FOB', 'Two lots', '520811', '900 KGM', '600 KGM', '40 kg · 0.5 m³', 'Cancelled'])
    expect(p.text()).toContain(said)
  expect(p.text().indexOf('COT · Cotton')).toBeLessThan(p.text().indexOf('This shipment is on hold'))
  const first = p.at.querySelector<HTMLButtonElement>('section section button[aria-expanded=true]')!
  await act(async () => first.click())
  expect(p.text()).not.toContain('COT · Cotton')
  expect(p.text()).toContain('PO-1')
})

it('says when the orders of a line could not be read', async () => {
  db({ 'rpc.fn_shipment_order_details': { error: { message: 'No connection' } } })
  const p = await show(board('ON_HOLD', [row(1)]))
  await openIt(p)
  await vi.waitFor(async () => {
    await settle()
    expect(p.at.querySelector('[role=alert]')?.textContent).toContain('No connection')
  })
})

it('on hold and finished shipments offer no step', async () => {
  const held = await show(board('ON_HOLD', [row(1, { steps: [step()] })]))
  await openIt(held)
  expect(held.text()).toContain('This shipment is on hold')
  const done = await show(board('DELIVERED', [row(1, { closed: '2026-12-20T10:00:00Z', by_party: true })]))
  await openIt(done)
  expect(done.at.querySelector('a')?.getAttribute('href')).toBe('/shipments/s1')
  const idle = await show(board('ORDER', [row(1)]))
  await openIt(idle)
  expect(idle.text()).toContain('No step waits here now')
})

it('what other organizations share has its own tab', async () => {
  const shared = [
    { shipment_id: 'x1', reference: 'EXT-1', owner_name: 'North', role: 'broker', status: 'PENDING', my_run: '' },
  ].map(s => ({ ...s, created_at: '2026-12-01T10:00:00Z' }))
  const p = await show(board('ORDER', [row(1)]), { shared, wanted: 'SHARED' })
  expect(p.text()).toContain('EXT-1')
  expect(p.text()).not.toContain('NIL-FIN-OFCL-0001')
  await p.press('SHARED WITH US1')
  expect(window.location.search).toBe('?tab=SHARED')
  expect(asked()).toEqual([])
})

it('starts a service provider with the bookings it has to fill in and what is shared with it', async () => {
  db()
  const base = { from_name: 'Nile Trading', module: 'LOU', mot: 'DOMT', sent_at: '2026-12-30T08:20:00Z' }
  const booking = { ...base, id: 's9', reference: 'NIL-LOU-DOMT-0009', no: 'NIL-LCND-0035', is_open: true }
  const shared = [
    { ...{ shipment_id: 's9', reference: 'NIL-LOU-DOMT-0009', owner_name: 'Nile Trading', role: 'trucker' } },
  ].map(s => ({ ...s, status: 'PENDING', my_run: null, created_at: '2026-12-30T08:05:00Z' }))
  const more = { shared, bookings: [{ ...booking, blank: true, answered_at: null }] }
  const none = board('TRIGGER', [], { tabs: [] })
  const p = await show(none, more)
  expect(p.text()).toContain('NIL-LCND-0035')
  const todo = [...p.at.querySelectorAll('a')].find(a => a.textContent === 'FILL IN THE DETAILS')
  expect(todo?.getAttribute('href')).toBe('/portal/bookings/s9')
  // a booking alone is enough, before the shipment stands in the list of what is shared
  const alone = (await show(none, { ...more, shared: [] })).text()
  expect(alone).toContain('NIL-LCND-0035')
  expect(alone).toContain('SHARED WITH US')
  // with shipments of its own, or another tab in the address, the page starts there
  expect((await show(board('TRIGGER', [row(1)]), more)).text()).not.toContain('NIL-LCND-0035')
  expect((await show(none, { ...more, wanted: 'JOURNEY' })).text()).not.toContain('NIL-LCND-0035')
})

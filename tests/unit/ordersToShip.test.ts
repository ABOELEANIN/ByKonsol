// @vitest-environment jsdom
// The tab 0_ORDERS of SHIPMENTS: approved orders with goods still to ship, in groups by the week of their readiness day.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { ShipmentBoard, type Board, type ToShip } from '@/features/shipments/list'
import { countOf, dayOf, leftOf, weekOf, type ToShipOrder } from '@/features/shipments/lib/toShip'
import { fakeDb, type Call } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/shipments',
}))

const line = { line_no: 1, item_code: 'YARN', description: 'Cotton yarn', names: null, uom: 'KG' }
const order = (n: number, more: Partial<ToShipOrder> = {}): ToShipOrder => ({
  ...{ id: `o${n}`, kind: 'PO', no: `PO-${n}`, date: '2026-12-01', ready: '2026-12-28', incoterm: 'FOB' },
  ...{ notes: null, party: 'Delta', country: 'CN', module: 'FIN', partly: true, edit: true, ship: true },
  lines: [
    { ...line, id: `l${n}`, ordered: 100, shipped: 40, left: 60 },
    { ...line, id: `m${n}`, line_no: 2, ordered: 5, shipped: 5, left: 0 },
  ],
  ...more,
})
const answer = (groups: ToShip['groups'], rows: ToShipOrder[] = []): ToShip => ({
  ...{ week: '2026-12-26', size: 25, groups, rows },
})
const board: Board = { tab: 'TRIGGER', size: 25, tabs: [], rows: [] }
let calls: ReturnType<typeof fakeDb>
const db = (answers: Record<string, unknown> = {}) => {
  calls = fakeDb({ 'rpc.fn_shipment_board': board, ...answers })
  now.db = calls.db
}
const asked = (name = 'fn_orders_to_ship') =>
  calls.calls.filter((c: Call) => c.on === `rpc.${name}`).map(c => c.value as Record<string, unknown>)
const settle = (ms = 20) => act(async () => void (await new Promise(r => setTimeout(r, ms))))
const show = async (toShip: ToShip | null) => {
  const p = await partOf(ShipmentBoard, { first: board, shared: [], toShip, wanted: 'ORDERS', whole: true })
  await vi.waitFor(async () => {
    await settle()
    expect(p.at.querySelector('section') ?? p.at.textContent?.includes('NO ORDERS')).toBeTruthy()
  })
  return p
}
const press = async (p: { at: Element }, label: string) => {
  const box = p.at.querySelector<HTMLButtonElement>(`section[aria-label="${label}"] > button`)!
  await act(async () => box.click())
  await settle()
}
beforeEach(() => db())

it('an order whose module is switched off is shown with the reason, and cannot be shipped', async () => {
  const off = order(1, { module: 'LIN', off: true, ship: false })
  db({ 'rpc.fn_orders_to_ship': answer({ READY: 1 }, [off]) })
  const p = await show(answer({ READY: 1 }, [off]))
  await press(p, 'READY')
  await press(p, 'PO-1')
  expect(p.text()).toContain('LIN is switched off for this organization')
  await p.leave()
})

it('counts the orders and says which week a group is', () => {
  expect(countOf(answer({ READY: 2, NOT_READY: 3 }))).toBe(5)
  expect(countOf(null)).toBe(0)
  expect(weekOf('2026-12-26', 1)).toBe(`${dayOf('2027-01-02')} – ${dayOf('2027-01-07')}`)
  expect(leftOf(order(1))).toEqual(['l1'])
})

it('shows the five groups in their order, all closed, and reads one when it opens', async () => {
  db({ 'rpc.fn_orders_to_ship': answer({ DELAYED_1: 1 }, [order(1)]) })
  const p = await show(answer({ DELAYED_1: 1 }))
  expect([...p.at.querySelectorAll('section')].map(s => s.getAttribute('aria-label'))).toEqual([
    ...['DELAYED 2 WEEKS', 'DELAYED 1 WEEK', 'READY', 'READY NEXT WEEK', 'NOT READY'],
  ])
  expect(p.at.querySelectorAll('section [aria-expanded=true]')).toHaveLength(0)
  expect(p.at.textContent).toContain('0_ORDERS1')
  expect(asked()).toEqual([])
  await press(p, 'DELAYED 1 WEEK')
  expect(asked()[0]).toMatchObject({ p_group: 'DELAYED_1', p_page: 1 })
  expect(p.at.textContent).toContain('PARTLY SHIPPED')
  expect(p.at.textContent).not.toContain('Cotton yarn')
  await press(p, 'PO-1')
  expect(p.at.textContent).toContain('YARN · Cotton yarn')
  expect(p.at.textContent).toContain('60 KG')
  expect(p.at.querySelector('a[href*="/shipments/new"]')?.getAttribute('href')).toBe('/shipments/new?kind=PO&lines=l1')
  await press(p, 'READY')
  expect(p.at.textContent).toContain('NO ORDERS IN THIS GROUP')
})

it('saves the readiness day, and reads the groups again', async () => {
  db({ 'rpc.fn_orders_to_ship': answer({ READY: 1 }, [order(1)]) })
  const p = await show(answer({ READY: 1 }))
  await press(p, 'READY')
  await press(p, 'PO-1')
  const before = asked().length
  await p.type('2027-01-04', 'input[type=date]')
  await act(async () => p.button('SAVE')!.click())
  await settle()
  expect(asked('fn_order_ready_save')).toEqual([{ p_order: 'o1', p_ready_on: '2027-01-04' }])
  expect(p.at.textContent).toContain('The readiness day is saved.')
  expect(
    asked()
      .slice(before)
      .map(a => a.p_group),
  ).toEqual([undefined, 'READY'])
})

it('says why a day was not saved, and keeps the order open', async () => {
  db({
    ...{ 'rpc.fn_orders_to_ship': answer({ READY: 1 }, [order(1)]) },
    'rpc.fn_order_ready_save': { error: { message: 'Somebody edits it' } },
  })
  const p = await show(answer({ READY: 1 }))
  await press(p, 'READY')
  await press(p, 'PO-1')
  await p.type('', 'input[type=date]')
  await act(async () => p.button('SAVE')!.click())
  await settle()
  expect(asked('fn_order_ready_save')[0]).toMatchObject({ p_ready_on: null })
  expect(p.at.textContent).toContain('Somebody edits it')
  expect(p.at.textContent).toContain('Cotton yarn')
})

it('offers nothing to a person who may only look, and goes on to the next page', async () => {
  const many = Array.from({ length: 25 }, (_, i) => order(i, { edit: false, ship: false, partly: false, ready: null }))
  db({
    'rpc.fn_orders_to_ship': (c: Call) =>
      answer({ NOT_READY: 26 }, (c.value as { p_page: number }).p_page === 2 ? [order(99)] : many),
  })
  const p = await show(answer({ NOT_READY: 26 }))
  await press(p, 'NOT READY')
  await press(p, 'PO-3')
  expect(p.at.textContent).toContain('NOT SHIPPED')
  expect(p.button('SAVE')).toBeFalsy()
  expect(p.at.querySelector('a[href*="/shipments/new"]')).toBeNull()
  await act(async () => p.button('SHOW MORE')!.click())
  await settle()
  expect(p.at.textContent).toContain('PO-99')
  expect(p.button('SHOW MORE')).toBeFalsy()
})

it('follows the filters of the page, and says when nothing is left or could not be read', async () => {
  db({ 'rpc.fn_orders_to_ship': answer({}) })
  const p = await show(answer({ READY: 1 }))
  await p.type('Delta', 'input[type=search]')
  await settle(400)
  expect(asked()[0]).toMatchObject({ p_search: 'Delta' })
  expect(p.at.textContent).toContain('NO ORDERS WITH GOODS STILL TO SHIP')
  db({ 'rpc.fn_orders_to_ship': { error: { message: 'No connection' } } })
  await p.type('Del', 'input[type=search]')
  await settle(400)
  expect(p.button('TRY AGAIN')).toBeTruthy()
})

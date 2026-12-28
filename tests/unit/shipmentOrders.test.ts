// @vitest-environment jsdom
// The card with the approved orders of a shipment: what it shows, and changing the list.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import OrdersCard from '@/features/shipments/components/detail/OrdersCard'
import type { ShipmentOrder, ShipmentOrders } from '@/features/shipments/lib/shipmentOrders'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
const router = vi.hoisted(() => ({ refresh: vi.fn(), page: 0 }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => `/shipments/${router.page}` }))

const order = (more: Partial<ShipmentOrder> = {}): ShipmentOrder => ({
  ...{ id: 'o1', order_no: 'PO-1', approved_on: '2026-12-02', approved_by: 'Mona', approval_ref: null },
  ...{ cancelled: false, ...more },
})
let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  vi.clearAllMocks()
  const orders = [{ ...order({ id: 'o2', order_no: 'PO-2' }), order_date: '2026-12-01', party: null, party_name: null }]
  server = fakeDb({ 'rpc.fn_shipment_order_choices': { kind: 'PO', orders } }, { id: 'u1' })
  backend.is = server.db
})
async function card(home: ShipmentOrders | null) {
  router.page++ // each test opens a page of its own, where the card is still closed
  const page = await partOf(OrdersCard, { shipmentId: 's1', module: 'FIN', home })
  await page.unfold()
  return page
}

it('shows each order with who approved it, and says when that is not known', async () => {
  const gone = order({ id: 'o3', order_no: 'PO-3', approved_on: null, approved_by: null, cancelled: true })
  const page = await card({ kind: 'PO', orders: [order(), gone] })
  expect(page.text()).toContain('Approved in the ERP: 2026-12-02 · Mona')
  expect(page.text()).toContain('No approval')
  expect(page.text()).toContain('Cancelled')
  expect(page.at.querySelector('a')?.getAttribute('href')).toBe('/orders/purchase')
  await page.leave()
})

it('is not there for a shipment without a kind of order', async () => {
  for (const home of [null, { kind: null, orders: [] }]) {
    const page = await card(home)
    expect(page.text()).toBe('')
    await page.leave()
  }
})

it('changes the orders; a refusal is told and leaves the list open', async () => {
  const page = await card({ kind: 'PO', orders: [order()] })
  await page.press('CHANGE ORDERS')
  // the list to choose from is loaded now
  for (let i = 0; i < 100 && !page.at.querySelector('select'); i++)
    await act(async () => new Promise(done => setTimeout(done, 50)))
  expect(page.text()).toContain('PO-1')
  await page.type('o2', 'select')
  server.answers['rpc.fn_shipment_orders_save'] = { error: { message: 'This shipment is cancelled' } }
  await page.press('SAVE')
  await act(async () => {})
  expect(page.text()).toContain('This shipment is cancelled')
  expect(router.refresh).not.toHaveBeenCalled()
  delete server.answers['rpc.fn_shipment_orders_save']
  await page.press('SAVE')
  await act(async () => {})
  expect(server.last('rpc.fn_shipment_orders_save', 'call')).toEqual({ p_shipment: 's1', p_orders: ['o1', 'o2'] })
  expect(router.refresh).toHaveBeenCalledTimes(1)
  await page.press('CHANGE ORDERS')
  await page.press('CANCEL')
  expect(page.button('CHANGE ORDERS')).toBeTruthy()
  await page.leave()
})

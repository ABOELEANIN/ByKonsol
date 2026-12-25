// @vitest-environment jsdom
// The form of a new shipment: it finds the process, creates the shipment once, and starts it.
import { act } from 'react'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import NewShipmentForm from '@/features/shipments/components/NewShipmentForm'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
const MODE = 'select[required]'
const count = () => server.writes().filter(w => w === 'shipments.insert').length
beforeEach(async () => {
  vi.clearAllMocks()
  const templates = [
    { id: 'shared', tenant_id: 'by', module_id: 'm1' },
    { id: 'own', tenant_id: 'c1', module_id: 'm1' },
  ]
  const base = { order_date: '2026-12-01', approved_on: '2026-12-02', approved_by: 'Mona', approval_ref: null }
  const orders = [
    { ...base, id: 'o1', order_no: 'PO-1', party: 'v1', party_name: 'Delta', incoterm: 'CIF' },
    { ...base, id: 'o2', order_no: 'PO-2', party: 'gone', party_name: null, incoterm: null },
  ]
  const choices = { 'rpc.fn_shipment_order_choices': { kind: 'PO', orders } }
  server = fakeDb(
    { templates, users: { tenant_id: 'c1' }, 'shipments.insert': { id: 'new' }, ...choices },
    { id: 'u1' },
  )
  backend.is = server.db
  page = await partOf(NewShipmentForm, { counterparties: [{ id: 'v1', name: 'Delta' }] })
  await page.type('FCL', MODE)
})
afterEach(() => page.leave())
const ORDERS = 'select[aria-label^="APPROVED"]'
const send = () =>
  act(async () => {
    page.at.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await new Promise(done => setTimeout(done, 0))
  })

it("takes the organization's own process, and opens the shipment", async () => {
  await page.press('LOU')
  // a container does not go by local transport
  expect((page.at.querySelector(MODE) as HTMLSelectElement).value).toBe('')
  await page.type('JMB', MODE)
  await page.type('o1', ORDERS)
  await page.type('Two pallets', 'input[placeholder^="Brief"]')
  await page.type('2', 'input[type=number]')
  await send()
  expect(server.last('shipments', 'insert')).toEqual({
    ...{
      tenant_id: 'c1',
      module_id: 'm1',
      template_id: 'own',
      reference: '',
      mot_code: 'JMB',
      description: 'Two pallets',
    },
    ...{ counterparty_id: 'v1', port_of_loading: null, port_of_discharge: null, incoterm: 'CIF', bl_type: null },
    ...{ bl_originals: 2, status: 'PENDING' },
  })
  expect(server.last('rpc.fn_shipment_orders_save', 'call')).toEqual({ p_shipment: 'new', p_orders: ['o1'] })
  expect(server.last('rpc.fn_shipment_start', 'call')).toEqual({ p_shipment: 'new' })
  expect(router.push).toHaveBeenCalledWith('/shipments/new')
})

it('says when there is no process, or when the shipment is refused', async () => {
  await page.type('o2', ORDERS)
  server.answers.templates = []
  await send()
  expect(page.text()).toContain('There is no process for this module yet.')
  server.answers.templates = NO
  await send()
  expect(page.text()).toContain('ERROR: Not allowed')
  expect(count()).toBe(0)
  expect(page.button('CREATE SHIPMENT')?.disabled).toBe(false)
})

it('a shipment that was created but not started is started by the next press, not created twice', async () => {
  await page.type('o2', ORDERS)
  server.answers['rpc.fn_shipment_start'] = NO
  await send()
  expect(page.text()).toContain('Not allowed')
  expect(router.push).not.toHaveBeenCalled()
  delete server.answers['rpc.fn_shipment_start']
  await send()
  expect(count()).toBe(1)
  expect(router.push).toHaveBeenCalledTimes(1)
})

it('starts from no order: nothing is created, and the page says what is missing', async () => {
  await send()
  expect(page.text()).toContain('Choose an approved order first')
  expect(count()).toBe(0)
})

it('takes more than one order, takes one off again, and forgets them with another way of shipping', async () => {
  await page.type('o2', ORDERS)
  await page.type('o1', ORDERS)
  expect(page.text()).toContain('PO-2 · 2026-12-01')
  expect(page.at.querySelector(ORDERS)).toBeNull()
  await page.press('REMOVE')
  expect(page.text()).toContain('PO-1 · Delta · 2026-12-01')
  await page.press('FIN')
  expect(page.button('REMOVE')).toBeFalsy()
  server.answers['rpc.fn_shipment_orders_save'] = NO
  await page.type('o1', ORDERS)
  await send()
  expect(page.text()).toContain('ERROR: Not allowed')
  expect(server.last('rpc.fn_shipment_start', 'call')).toBeUndefined()
})

it('says when there is no approved order, or when the list cannot be read', async () => {
  server.answers['rpc.fn_shipment_order_choices'] = { kind: 'SO', orders: [] }
  await page.press('LOU')
  expect(page.text()).toContain('There is no open, approved sales order.')
  server.answers['rpc.fn_shipment_order_choices'] = NO
  await page.press('LIN')
  expect(page.text()).toContain('Not allowed')
})

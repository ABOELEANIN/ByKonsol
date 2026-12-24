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
const count = () => server.writes().filter(w => w === 'shipments.insert').length
beforeEach(async () => {
  vi.clearAllMocks()
  const templates = [
    { id: 'shared', tenant_id: 'by', module_id: 'm1' },
    { id: 'own', tenant_id: 'c1', module_id: 'm1' },
  ]
  server = fakeDb({ templates, users: { tenant_id: 'c1' }, 'shipments.insert': { id: 'new' } }, { id: 'u1' })
  backend.is = server.db
  page = await partOf(NewShipmentForm, { counterparties: [{ id: 'v1', name: 'Delta' }] })
  await page.type(' FOU-1 ', 'input[placeholder^="e.g. FOU"]')
})
afterEach(() => page.leave())
const send = () =>
  act(async () => {
    page.at.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await new Promise(done => setTimeout(done, 0))
  })

it("takes the organization's own process, and opens the shipment", async () => {
  await page.press('LOU')
  await page.type('v1', 'select')
  await page.type('Two pallets', 'input[placeholder^="Brief"]')
  await page.type('2', 'input[type=number]')
  await send()
  expect(server.last('shipments', 'insert')).toEqual({
    ...{ tenant_id: 'c1', module_id: 'm1', template_id: 'own', reference: 'FOU-1', description: 'Two pallets' },
    ...{ counterparty_id: 'v1', port_of_loading: null, port_of_discharge: null, incoterm: 'FOB', bl_type: null },
    ...{ bl_originals: 2, status: 'PENDING' },
  })
  expect(server.last('rpc.fn_shipment_start', 'call')).toEqual({ p_shipment: 'new' })
  expect(router.push).toHaveBeenCalledWith('/shipments/new')
})

it('says when there is no process, or when the shipment is refused', async () => {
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
  server.answers['rpc.fn_shipment_start'] = NO
  await send()
  expect(page.text()).toContain('Not allowed')
  expect(router.push).not.toHaveBeenCalled()
  delete server.answers['rpc.fn_shipment_start']
  await send()
  expect(count()).toBe(1)
  expect(router.push).toHaveBeenCalledTimes(1)
})

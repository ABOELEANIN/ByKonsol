// @vitest-environment jsdom
// THE MOVEMENT of a shipment: the route, filled from the saved route of the vendor.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import PlanCard from '@/features/shipments/components/detail/PlanCard'
import type { ShipmentPlan } from '@/features/shipments/lib/plan'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/shipments/s1' }))

const site = (id: string, name: string) => ({ id, name, kind: 'WHS', place: 'Izmir, TR' })
const route = {
  ...{ mot: 'OFCL', origin: 'o2', pol: 'TRIZM', pot: 'GRPIR', pod: 'EGALY' },
  ...{ pof: 'EGCAI', destination: 'd1' },
}
const PLAN: ShipmentPlan = {
  ...{ module: 'FIN', abroad: true, inbound: true, may: true, planned_at: null, planned_by: null },
  ...{ mot: null, truck: null, origin: null, pol: null, pot: null, pod: null, pof: null, destination: null },
  ...{ from: 'Delta', to: 'Nile' },
  origins: [site('o1', 'Mill'), site('o2', 'Warehouse')],
  destinations: [site('d1', 'Factory')],
  routes: [route, { ...route, mot: 'APAX', origin: 'o1' }],
}
const places = [{ code: 'EGCAI', name: 'Cairo', country: 'EG', country_name: 'Egypt', office_code: '201' }]
type Props = { shipmentId: string; plan: ShipmentPlan | null }
let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<Props>>>
const open = async (change: Partial<ShipmentPlan> = {}) => {
  page = await partOf<Props>(PlanCard, { shipmentId: 's1', plan: { ...PLAN, ...change } })
  await page.unfold()
}
const boxes = () => [...page.at.querySelectorAll('select')].map(s => s.value)
const sent = () => (server.last('rpc.fn_shipment_plan_save', 'call') as { p: Record<string, unknown> })?.p
beforeEach(() => {
  server = fakeDb({
    ...{ 'rpc.fn_shipment_filing_places': places, 'rpc.fn_unlocode_search': [] },
    'rpc.fn_shipment_plan_save': { ...PLAN, ...route, planned_at: '2026-12-27T12:00:00Z', planned_by: 'Nadia' },
  })
  backend.is = server.db
})
afterEach(() => page.leave())

it('shows the ports of a shipment from abroad, none at home, and nothing about the Incoterm', async () => {
  await open()
  expect(page.text()).toContain('THE MOVEMENT')
  expect(page.text()).toContain('PORT OF TRANSIT (POT)')
  expect(page.text()).not.toContain('INCOTERM')
  await page.leave()
  await open({ inbound: false, abroad: false, module: 'LOU' })
  expect(page.text()).not.toContain('PORT OF')
})

it('starts from the saved route of the vendor, takes another one, and saves what stands in the boxes', async () => {
  await open({ routes: [route] })
  await page.press('PLAN THE ROUTE')
  expect(boxes()).toEqual(['0', 'OFCL', 'o2', 'd1'])
  await page.leave()
  await open()
  await page.press('PLAN THE ROUTE')
  expect(boxes()).toEqual(['', '', '', 'd1'])
  await page.type('1', 'select')
  expect(boxes()).toEqual(['1', 'APAX', 'o1', 'd1'])
  await page.press('Save as the usual route of this vendor')
  await page.press('SAVE')
  expect(sent()).toEqual({
    ...{
      mot: 'APAX',
      origin: 'o1',
      pol: 'TRIZM',
      pot: 'GRPIR',
      pod: 'EGALY',
      pof: 'EGCAI',
      destination: 'd1',
      keep: true,
    },
  })
  expect(page.text()).toContain('Nadia')
  expect(page.button('CHANGE THE ROUTE')).toBeTruthy()
})

it('a vendor with a route for each mode of transport: the boxes follow the mode that is chosen', async () => {
  const air = { ...route, mot: 'APAX', origin: 'o1', pol: 'TRIST', pod: 'EGCAI' }
  const any = { ...route, mot: 'OLCL', origin: null, pol: 'TRMER' }
  await open({ routes: [route, air, any] })
  await page.press('PLAN THE ROUTE')
  expect(boxes()).toEqual(['', '', '', 'd1'])
  const mode = 'select:has(option[value=APAX])'
  await page.type('APAX', mode)
  expect(boxes()).toEqual(['1', 'APAX', 'o1', 'd1'])
  // a route that leaves the origin facility open
  await page.type('OLCL', mode)
  expect(boxes()).toEqual(['2', 'OLCL', 'o1', 'd1'])
  // no route by courier: the ports of the route before it do not stay
  await page.type('FEXP', mode)
  expect(boxes()).toEqual(['', 'FEXP', 'o1', 'd1'])
  await page.press('SAVE')
  expect(sent()).toMatchObject({ mot: 'FEXP', pol: '', pot: '', pod: '', pof: '' })
  await page.leave()
  await open({ routes: [route, air], mot: 'APAX' })
  await page.press('PLAN THE ROUTE')
  expect(boxes()).toEqual(['1', 'APAX', 'o1', 'd1'])
})

it('without a saved route: the only facility is chosen already, a mainland shipment sends no ports', async () => {
  await open({ module: 'LIN', abroad: false, routes: [], pol: 'EGALY' })
  await page.press('PLAN THE ROUTE')
  expect(boxes()).toEqual(['', '', 'd1'])
  await page.type('DOMT', 'select')
  await page.press('SAVE')
  expect(sent()).toMatchObject({ mot: 'DOMT', pol: '', destination: 'd1', keep: false })
})

it('a shipment at home shows its truck beside the mode of transport, when it is known', async () => {
  await open({ module: 'LOU', abroad: false, mot: 'DOMT', truck: 'RTEGJM-DY42' })
  for (const text of ['DOMT-MAINLAND TRUCK', 'TRUCK TYPE', 'RTEGJM-DY42']) expect(page.at.textContent).toContain(text)
  await page.leave()
  await open({ module: 'LOU', abroad: false, mot: 'DOMT' })
  expect(page.at.textContent).not.toContain('TRUCK TYPE')
})

it('offers the places of filing, and says why a plan is refused', async () => {
  server.answers['rpc.fn_shipment_plan_save'] = { error: { message: 'Choose the port of filing' } }
  await open({ routes: [] })
  await page.press('PLAN THE ROUTE')
  const filing = 'input[placeholder^="Search by name"]'
  await act(async () => page.at.querySelector<HTMLInputElement>(filing)?.focus())
  await page.type('cai', filing)
  await vi.waitFor(() => expect(page.at.querySelector('[role=option]')?.textContent).toContain('EGCAI'), 4000)
  await page.press('SAVE')
  expect(page.text()).toContain('Choose the port of filing')
})

it('is only read by other teams, and not shown for another kind of process', async () => {
  await open({ may: false })
  expect(page.button('PLAN THE ROUTE')).toBeFalsy()
  await page.show({ shipmentId: 's1', plan: null })
  expect(page.text()).toBe('')
})

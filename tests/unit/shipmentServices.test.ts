// @vitest-environment jsdom
// THE SERVICE of a shipment: the services of each move, ticked at first when the organization arranges them by the Incoterm.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import ServiceCard from '@/features/shipments/components/detail/ServiceCard'
import { byMove, type Service, type ShipmentServices } from '@/features/shipments/lib/services'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/shipments/s1' }))

const service = (key: string, move: string, who: Service['who']): Service => ({
  ...{ key, item: null, name: key.slice(2), names: null, move, who },
})
const truck = service('S:TRUCK', 'PDL', 'OWN')
const SERVICES: ShipmentServices = {
  ...{ may: true, planned: true, module: 'FIN', inbound: true, mot: 'OFCL', at: null, by: null },
  incoterm: { code: 'FOB', name: 'Free on board', pre: 'S', export: 'S', main: 'B', import: 'B', on: 'B' },
  list: [truck, service('S:PACK', 'POR', 'OTHER'), service('I:WASH', 'ALL', null)],
  chosen: [],
}
type Props = { shipmentId: string; services: ShipmentServices }
let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<Props>>>
const open = async (change: Partial<ShipmentServices> = {}) => {
  page = await partOf<Props>(ServiceCard, { shipmentId: 's1', services: { ...SERVICES, ...change } })
  await page.unfold()
}
const ticked = () => [...page.at.querySelectorAll('input')].map(i => i.checked)
beforeEach(() => {
  server = fakeDb({ 'rpc.fn_shipment_services_save': { ...SERVICES, at: '2026-12-27', chosen: [truck] } })
  backend.is = server.db
})

it('says by the Incoterm who arranges each part, marks the own ones, and warns when it does not fit the mode', async () => {
  await open()
  const text = () => page.at.textContent
  expect(text()).toMatch(/TO THE MAIN CARRIERSELLER.*EXPORT CUSTOMSSELLER.*MAIN TRANSPORTBUYER ●/)
  expect(text()).toContain('use FCC')
  await open({ inbound: false, module: 'LOU', mot: null })
  expect(text()).toContain('TO THE MAIN CARRIERSELLER ●')
  expect(text()).not.toContain('CUSTOMS')
  expect(text()).not.toContain('use FCC')
  await open({ incoterm: null })
  expect(text()).toContain('This shipment has no Incoterm')
})

it('puts the services under their move, and an unknown move under the whole shipment', () => {
  const moves = byMove([...SERVICES.list, service('S:ODD', 'MOON', null)])
  expect(moves.map(m => [m.move, m.services.length])).toEqual([
    ['POR', 1],
    ['PDL', 1],
    ['ALL', 2],
  ])
})

it('ticks at first what the organization arranges, and saves what is ticked', async () => {
  await open()
  expect(page.at.textContent).toContain('No services are chosen yet.')
  await page.press('CHOOSE THE SERVICES')
  // in the order of the journey: packing, truck, washing
  expect(ticked()).toEqual([false, true, false])
  expect(page.at.textContent).toContain('The vendor arranges this')
  await act(async () => page.at.querySelectorAll('input')[2].click())
  await page.press('SAVE')
  expect(server.last('rpc.fn_shipment_services_save', 'call')).toEqual({
    p_shipment: 's1',
    p_keys: ['S:TRUCK', 'I:WASH'],
  })
  expect(page.at.textContent).toContain('CHANGE THE SERVICES')
})

it('keeps a chosen service that no longer fits, and tells an empty choice from none', async () => {
  await open({ at: '2026-12-27', chosen: [service('I:OLD', 'ALL', null)], inbound: false })
  await page.press('CHANGE THE SERVICES')
  expect(ticked()).toEqual([false, false, false, true])
  expect(page.at.textContent).toContain('The customer arranges this')
  await open({ at: '2026-12-27' })
  expect(page.at.textContent).toContain('This shipment needs no service.')
})

it('waits for the route, and shows no button to who may only read', async () => {
  await open({ planned: false })
  expect(page.at.textContent).toContain('Plan the route first')
  expect(page.at.textContent).not.toContain('CHOOSE THE SERVICES')
  await open({ may: false })
  expect(page.at.textContent).not.toContain('CHOOSE THE SERVICES')
})

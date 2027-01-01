// @vitest-environment jsdom
// Advice on weight and volume where equipment is chosen (docs/adr/0128): it says what is missing and refuses nothing.
import { beforeEach, expect, it, vi } from 'vitest'
import LoadCard from '@/features/shipments/components/load/LoadCard'
import NewLoad from '@/features/shipments/components/load/NewLoad'
import { fitOf, spaceOf } from '@/features/shipments/lib/fit'
import type { LoadChoices, OpenRequest, RequestFacts, ShipmentLoad } from '@/features/shipments/lib/load'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'
import { chooseVehicle, VEHICLES } from './support/vehicles'

const now = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/shipments' }))
beforeEach(() => {
  now.db = fakeDb({ 'rpc.fn_vehicles': VEHICLES }).db
})

const goods = (kg: number | null, m3: number | null, id = 'r1'): RequestFacts => ({
  ...{
    id,
    ref: 'NIL-SRQ-0001',
    module: 'LIN',
    mot: 'DOMT',
    country: 'EG',
    party: 'Vendor',
    at: '2026-12-27T10:00:00Z',
  },
  ...{ pol: null, pod: null, from: 'EGCAI', to: 'EGALY', kg, m3, lines: 1, orders: ['PO-1'] },
})
const fit = (requests: RequestFacts[], ...used: [string, number][]) =>
  fitOf(
    VEHICLES,
    requests,
    used.map(([code, qty]) => ({ code, qty })),
  )
const JUMBO = 'RTEGJM-DY42'

it('compares the weight and the volume, and counts how many the goods need', () => {
  expect(fit([goods(4000, 10)], [JUMBO, 1])).toEqual({
    kg: { goods: 4000, carries: 3000, needs: 2, over: true },
    m3: { goods: 10, carries: 16, needs: 1, over: false },
    only: JUMBO,
  })
  // one ton of foam: light, and twenty trucks by volume
  expect(fit([goods(1000, 320)], [JUMBO, 1])).toMatchObject({
    kg: { needs: 1, over: false },
    m3: { needs: 20, over: true },
  })
  // exactly full is not too much
  expect(fit([goods(3000, 16)], [JUMBO, 1])).toMatchObject({
    kg: { needs: 1, over: false },
    m3: { needs: 1, over: false },
  })
})

it('adds several requests and several kinds together', () => {
  const two = fit([goods(3000, 10), goods(1000, 30, 'r2')], [JUMBO, 2], ['CNDYGP-20ST', 1])
  expect(two).toMatchObject({
    kg: { goods: 4000, carries: 34130, needs: null },
    m3: { goods: 40, carries: 65.2 },
    only: null,
  })
})

it('never turns a missing figure into a number', () => {
  const open = fit([goods(700, 40)], ['PUEGTM-SC42', 1])
  expect(open).toMatchObject({ kg: { over: false }, m3: { goods: 40, carries: null, needs: null, over: false } })
  expect(fit([goods(700, 4)], ['RTEGJM-XC42', 1])).toMatchObject({
    kg: { carries: null, over: false },
    m3: { carries: null },
  })
  expect(fit([goods(null, 4), goods(5, 4, 'r2')], [JUMBO, 1])).toMatchObject({ kg: { goods: null }, m3: { goods: 8 } })
  expect(spaceOf({ end: 'DY42', name: 'Day cab', size: [400, 200, 40] })).toBeNull()
})

it('says nothing for goods counted by weight or volume, or for an unknown vehicle', () => {
  expect(fit([goods(5, 1)], ['KGM', 5])).toBeNull()
  expect(fit([goods(5, 1)], ['RTZZZZ-DY42', 1])).toBeNull()
  expect(fit([], [JUMBO, 1])).toBeNull()
  expect(fitOf(null, [goods(5, 1)], [{ code: JUMBO, qty: 1 }])).toBeNull()
})

it('advises while the equipment is chosen, and takes any number of trucks', async () => {
  const request: OpenRequest = { ...goods(1000, 320), missing: null, providers: [{ key: 'O:a', name: 'Carrier A' }] }
  const choices: LoadChoices = { may: true, requests: [request], equipment: { DOMT: [] }, loads: [] }
  const page = await partOf(NewLoad, { choices, first: 'r1' })
  await chooseVehicle(page, 'RTEGJM')
  const advice = () => page.at.querySelector('[role=status][aria-label="WEIGHT AND VOLUME"]')!.textContent
  expect(advice()).toContain('The goods are larger than the cargo space of this equipment.')
  expect(advice()).toContain(`Needed for the goods ${JUMBO}120`)
  const submit = () => [...page.at.querySelectorAll('button')].find(b => b.textContent === 'SUBMIT')!
  expect(submit().disabled).toBe(false)
  await page.type('25', `input[aria-label="QTY ${JUMBO}"]`)
  expect(advice()).toContain('The goods fit by weight and by volume.')
  expect(submit().disabled).toBe(false)
})

it('stands on the shipment too, and says which figure is missing', async () => {
  const load: ShipmentLoad = {
    ...{ request: false, provider: 'Carrier A', at: null, by: null, hidden: true, offer: null },
    ...{ equipment: [{ code: 'PUEGTM-SC42', qty: 1 }], requests: [goods(900, null)] },
  }
  const page = await partOf(LoadCard, { id: 's1', load, way: null })
  await page.unfold()
  await vi.waitFor(() => expect(page.at.textContent).toContain('heavier than the payload'))
  expect(page.at.textContent).toContain('A shipping request has no volume.')
  expect(page.at.textContent).toContain('The volume of this equipment is missing.')
})

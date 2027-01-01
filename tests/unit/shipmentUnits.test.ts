// @vitest-environment jsdom
// Every truck and container of a shipment has a line of its own (docs/adr/0080).
import { beforeEach, expect, it, vi } from 'vitest'
import JourneyCard from '@/features/shipments/components/detail/JourneyCard'
import Booking from '@/features/shipments/components/portal/Booking'
import type { Details, Journey, MyBooking } from '@/features/shipments/lib/journey'
import {
  lackingUnits,
  unitForm,
  unitsToSave,
  weightOfTrucks,
  type Unit,
  type UnitKey,
} from '@/features/shipments/lib/units'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/shipments' }))

const blank: Unit['now'] = {
  ...{ no: null, loading: null, etd: null, eta: null, driver: null, phone: null, seal: null, gross: null },
  ...{ tare: null, vgm: null, temperature: null, oversize: null, last_cargo: null },
}
const truck = (n: number, code: string, more: Partial<Unit['now']> = {}): Unit => ({
  ...{ n, code, kind: 'TRUCK', show: ['no', 'loading', 'etd', 'eta', 'driver', 'phone', 'gross'], party: null },
  ...{ need: ['no', 'loading', 'etd', 'eta'], now: { ...blank, ...more } },
})
const container = (n: number, code: string, extra: UnitKey[] = [], more: Partial<Unit['now']> = {}): Unit => ({
  ...{ n, code, kind: 'CONTAINER', show: ['no', 'seal', 'gross', 'tare', 'vgm', ...extra], party: null },
  ...{ need: ['no', ...extra.filter(k => k === 'temperature')], now: { ...blank, ...more } },
})
const none: Details = {
  ...{ carrier: null, vessel: null, voyage: null, docs: null, gate: null, etd: null, eta: null, atd: null, ata: null },
  ...{ confirmation: null, loading: null },
}
const travel = {
  ...{ load: null, mot: 'DOMT', category: null, route: [], now: none, folder: 't1', side: 'CONSIGNEE' as const },
  parties: [
    { id: 'p1', name: 'Cairo Store', loading: null },
    { id: 'p2', name: 'Giza Store', loading: null },
  ],
  ...{ acids: null, ucrd: null, lcn: 'EZN-LCND-0035', steps: [], bills: [], bill_before: null },
  ...{ finished: false, running: true, open: true },
  fields: {
    ...{ mode: 'ROAD', home: true, bill: null, answer_need: [] },
    show: ['carrier', 'vessel', 'voyage', 'etd', 'eta'],
    need: ['vessel', 'voyage', 'etd', 'eta'],
    ...{ answer: ['confirmation', 'loading'], hours: ['eta'] },
  } satisfies Journey['fields'],
}
const asked = {
  ...{ asked: null, note: null, sent: '2026-12-30T08:00:00Z', mailed: null, answered: null, remark: null },
  ...{ by_provider: true, changed: false },
}
const mine = (more: Partial<MyBooking> = {}): MyBooking => ({
  ...{
    ...travel,
    id: 's1',
    ref: 'EZN-LOU-DOMT-0078',
    from: 'Nile',
    equipment: '(1/PUEGDB-SC42, 1/RTEGJM-DY42)',
    booking: asked,
  },
  ...{ cargo: null, goods: [], units: [truck(1, 'PUEGDB-SC42'), truck(2, 'RTEGJM-DY42')] },
  ...more,
})
let calls: ReturnType<typeof fakeDb>
beforeEach(() => {
  calls = fakeDb({})
  now.db = calls.db
})
type Page = Pick<Awaited<ReturnType<typeof partOf>>, 'at' | 'type'>
const box = (page: Page, line: string, heading: string) =>
  [...page.at.querySelectorAll(`[role=group][aria-label="${line}"] label`)]
    .find(l => l.firstElementChild?.textContent?.startsWith(heading))
    ?.querySelector<HTMLInputElement>('input,select')
const fill = async (page: Page, line: string, heading: string, value: string) => {
  box(page, line, heading)?.setAttribute('data-box', '')
  await page.type(value, '[data-box]')
  box(page, line, heading)?.removeAttribute('data-box')
}

it('asks for each truck its own number, dates and driver', async () => {
  const fleet = { trucks: [{ no: 'ABC 1', code: 'PUEGDB-SC42' }], drivers: [{ name: 'Sami', phone: '0100' }] }
  calls = fakeDb({ 'rpc.fn_booking_answer': mine({ booking: { ...asked, answered: '2026-12-30T09:00:00Z' } }) })
  now.db = calls.db
  const page = await partOf(Booking, { booking: mine({ fleet }) })
  expect(page.at.querySelectorAll('[role=group]')).toHaveLength(2)
  expect(page.text()).toContain('Fields still empty: 8')
  expect(page.text()).not.toContain('EXPECTED LOADING DATE')
  for (const [line, no] of [
    ['1/2 PUEGDB-SC42', 'ABC 1'],
    ['2/2 RTEGJM-DY42', 'ABC 2'],
  ]) {
    await fill(page, line, 'TRUCK NUMBER', no)
    await fill(page, line, 'TRUCK LOADING DATE', '2027-01-02')
    await fill(page, line, 'DEPARTURE (ETD)', '2027-01-03')
    await fill(page, line, 'ARRIVAL AT THE FACILITY', '2027-01-04T09:30')
  }
  await fill(page, '1/2 PUEGDB-SC42', 'NAME OF THE DRIVER', 'Sami')
  await fill(page, '2/2 RTEGJM-DY42', 'CONSIGNEE', 'p2')
  await page.press('SEND THE DETAILS')
  const { p } = calls.last('rpc.fn_booking_answer', 'call') as { p: { units: ReturnType<typeof unitsToSave> } }
  expect(p.units).toMatchObject([
    {
      n: 1,
      code: 'PUEGDB-SC42',
      party: null,
      now: { no: 'ABC 1', loading: '2027-01-02', driver: 'Sami', phone: '0100' },
    },
    { n: 2, code: 'RTEGJM-DY42', party: 'p2', now: { no: 'ABC 2', eta: new Date('2027-01-04T09:30').toISOString() } },
  ])
  expect(p).not.toHaveProperty('vessel')
})

it('shows every truck of an answered booking', async () => {
  const units = [truck(1, 'PUEGDB-SC42', { no: 'ABC 1' }), { ...truck(2, 'RTEGJM-DY42', { no: 'ABC 2' }), party: 'p2' }]
  const page = await partOf(Booking, {
    booking: mine({ units, booking: { ...asked, answered: '2026-12-30T09:00:00Z' } }),
  })
  expect(page.text()).toContain('ABC 1')
  expect(page.text()).toContain('ABC 2')
  expect(page.text()).toContain('CONSIGNEEGiza Store')
  expect(page.button('FILL IN THE CONTAINERS')).toBeUndefined()
})

it('saves the containers on their own, each with the details of its type', async () => {
  const units = [container(1, 'CNDYGP-40HC'), container(2, 'CNCLRF-40HC', ['temperature'])]
  const fields = { ...travel.fields, mode: 'SEA', home: false, hours: [] }
  const journey: Journey = { ...travel, fields, units, may: true, provider: 'Forwarder A', booking: null }
  const done = { ...journey, units: units.map(u => ({ ...u, now: { ...u.now, no: 'CSQU3054383', temperature: -18 } })) }
  calls = fakeDb({ 'rpc.fn_booking_containers_save': done })
  now.db = calls.db
  const page = await partOf(JourneyCard, { shipmentId: 's1', journey })
  await page.unfold()
  expect(page.text()).toContain('Fill in every container as soon as its number is known.')
  await page.press('FILL IN THE CONTAINERS')
  expect(box(page, '1/2 CNDYGP-40HC', 'TEMPERATURE')).toBeUndefined()
  await fill(page, '1/2 CNDYGP-40HC', 'CONTAINER NUMBER', 'CSQU3054383')
  await fill(page, '2/2 CNCLRF-40HC', 'TEMPERATURE', '-18')
  await page.press('SAVE THE CONTAINERS')
  expect(calls.last('rpc.fn_booking_containers_save', 'call')).toMatchObject({
    p_shipment: 's1',
    p_units: [
      { n: 1, code: 'CNDYGP-40HC', now: { no: 'CSQU3054383' } },
      { n: 2, code: 'CNCLRF-40HC', now: { temperature: '-18' } },
    ],
  })
  expect(page.button('CHANGE THE CONTAINERS')).toBeDefined()
})

it('counts what is still empty, and keeps an empty box empty', () => {
  const units = [
    truck(1, 'PUEGDB-SC42', { no: 'A', loading: '2027-01-02' }),
    container(2, 'CNCLRF-20ST', ['temperature']),
  ]
  const form = unitForm(units, { hours: ['eta'] })
  expect(lackingUnits(units, form)).toBe(4)
  expect(unitsToSave(units, form, { hours: ['eta'] })[0].now).toMatchObject({ no: 'A', eta: '', etd: '' })
})

it('adds the trucks up beside the weight of the shipment: advice, and nothing is refused', async () => {
  const page = await partOf(Booking, { booking: mine({ cargo_kg: 5000 }) })
  const status = () => page.at.querySelector('[aria-label="CARGO ON THE TRUCKS"]')?.textContent ?? ''
  expect(status()).toBe('')
  await fill(page, '1/2 PUEGDB-SC42', 'CARGO WEIGHT (KG)', '2000')
  expect(status()).toContain('2,000 kg')
  expect(status()).not.toContain('do not add up') // the other truck may carry the rest
  await fill(page, '2/2 RTEGJM-DY42', 'CARGO WEIGHT (KG)', '2500')
  expect(status()).toContain('4,500 kg')
  expect(status()).toContain('do not add up')
  await fill(page, '2/2 RTEGJM-DY42', 'CARGO WEIGHT (KG)', '3000')
  expect(status()).not.toContain('do not add up')
  expect(page.text()).toContain('Fields still empty: 8') // the weights are not needed
})

it('a weight above the shipment is told at once; without a weight of the shipment there is no advice', () => {
  const units = [truck(1, 'PUEGDB-SC42', { gross: 6000 }), truck(2, 'RTEGJM-DY42')]
  const form = unitForm(units, { hours: [] })
  expect(weightOfTrucks(units, form, 5000)).toEqual({ kg: 6000, shipment: 5000, differs: true })
  expect(weightOfTrucks(units, form, null)).toBeNull()
})

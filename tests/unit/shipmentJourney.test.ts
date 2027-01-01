// @vitest-environment jsdom
// STEP 4, THE JOURNEY (docs/adr/0055): a booking is requested with the details or blank, and the service provider answers it.
import { beforeEach, expect, it, vi } from 'vitest'
import JourneyCard from '@/features/shipments/components/detail/JourneyCard'
import Booking from '@/features/shipments/components/portal/Booking'
import { BookingList } from '@/features/shipments/components/portal/RequestList'
import type { Booking as Asked, Details, Journey, MyBooking, Papers } from '@/features/shipments/lib/journey'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown, refresh: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: now.refresh }), usePathname: () => '/shipments' }))

const none: Details = {
  ...{ carrier: null, vessel: null, voyage: null, docs: null, gate: null, etd: null, eta: null, atd: null, ata: null },
  ...{ confirmation: null, loading: null },
}
const full: Details = {
  ...{ ...none, carrier: 'Blue Line', vessel: 'Test Star', voyage: '77E', docs: '2026-12-29T14:30:00+00:00' },
  ...{ gate: '2026-12-30T10:00:00+00:00', etd: '2026-12-31T00:00:00+00:00', eta: '2027-01-20T00:00:00+00:00' },
}
const travel = {
  ...{ load: 'OFCL', mot: 'OFCL', category: { code: 'OFRT', name: 'Ocean Freight' } },
  route: [
    { point: 'POL', place: 'CNSHA' },
    { point: 'POD', place: 'EGALY' },
  ],
  fields: {
    mode: 'SEA',
    show: ['carrier', 'vessel', 'voyage', 'docs', 'gate', 'etd', 'eta'],
    need: ['vessel', 'voyage', 'docs', 'gate', 'etd', 'eta'],
    ...{ answer: [], answer_need: [], bill: null, home: false, hours: ['docs', 'gate'] },
  } satisfies Journey['fields'],
}
/** The papers of a shipment without ACID number and bill: tests/unit/shipmentTillLoaded.test.ts has them */
const papers: Papers = {
  ...{
    folder: 't1',
    side: 'SHIPPER',
    parties: [],
    acids: null,
    ucrd: null,
    lcn: null,
    steps: [],
    bills: [],
    bill_before: null,
  },
  ...{ finished: false, running: true },
}
const asked = (more: Partial<Asked> = {}): Asked => ({
  ...{ asked: null, note: null, sent: '2026-12-28T10:00:00Z', mailed: null, answered: null, remark: null },
  ...{ by_provider: true, changed: false },
  ...more,
})
const journey = (more: Partial<Journey> = {}): Journey => ({
  ...{ ...travel, ...papers, now: none, may: true, open: true, provider: 'Forwarder A', booking: null },
  ...more,
})
const mine = (more: Partial<MyBooking> = {}): MyBooking => ({
  ...{
    ...travel,
    ...papers,
    now: none,
    id: 's1',
    ref: 'NIL-FIN-OFCL-0001',
    from: 'Nile Foods',
    equipment: '(2/CNDYGP-20ST)',
  },
  ...{ open: true, booking: asked(), cargo: { kg: 1200, m3: null, packages: null } },
  goods: [{ name: 'Cotton', qty: 5, uom: 'KGM' }],
  ...more,
})
let calls: ReturnType<typeof fakeDb>
const db = (answers: Record<string, unknown> = {}) => {
  calls = fakeDb(answers)
  now.db = calls.db
}
const mail = vi.fn()
beforeEach(() => {
  db()
  mail.mockReset().mockResolvedValue({ ok: true, json: async () => ({ sent: 1 }) })
  vi.stubGlobal('fetch', mail)
})
type Page = Pick<Awaited<ReturnType<typeof partOf>>, 'at' | 'type'>
const boxOf = (page: Page, heading: string) => {
  const label = [...page.at.querySelectorAll('label')].find(l => l.firstElementChild?.textContent?.startsWith(heading))
  return label?.querySelector<HTMLInputElement>('input:not([type=radio]),textarea')
}
const fill = async (page: Page, heading: string, value: string) => {
  boxOf(page, heading)?.setAttribute('data-box', '')
  await page.type(value, '[data-box]')
  boxOf(page, heading)?.removeAttribute('data-box')
}
const card = async (j: Journey) => {
  const page = await partOf(JourneyCard, { shipmentId: 's1', journey: j })
  await page.unfold()
  return page
}

it('takes a day for departure and arrival, and an hour with the cut-offs only', async () => {
  const page = await card(journey())
  await page.press('EDIT')
  const kinds = ['DOCUMENTS CUT-OFF', 'GATE IN CUT-OFF', 'DEPARTURE', 'ARRIVAL', 'ACTUAL DEPARTURE', 'ACTUAL ARRIVAL']
  expect(kinds.map(k => boxOf(page, k)?.type)).toEqual([
    ...['datetime-local', 'datetime-local', 'date', 'date', 'date', 'date'],
  ])
})

it('names the mode of transport with its master category from Master Data', async () => {
  const page = await card(journey())
  expect(page.text()).toContain('MASTER CATEGORYOFRT Ocean Freight')
  expect(page.text()).toContain('MODE OF TRANSPORT (MOT)OFCL')
  const other = await card(journey({ mot: 'RFC', category: null }))
  expect(other.text()).not.toContain('MASTER CATEGORY')
  expect(other.text()).toContain('MODE OF TRANSPORT (MOT)RFC')
})

it('requests a booking with the details, and writes to the service provider', async () => {
  const sent = journey({ now: full, booking: asked({ asked: full }) })
  db({ 'rpc.fn_booking_send': sent })
  const page = await card(journey({ now: { ...full, voyage: null } }))
  expect(page.text()).toContain('No booking is requested yet.')
  await page.press('REQUEST A BOOKING')
  expect(page.text()).toContain('Forwarder A')
  expect(page.button('SEND THE REQUEST')?.disabled).toBe(true)
  expect(page.text()).toContain('Fields still empty: 1')
  await fill(page, 'VOYAGE', '77E')
  await fill(page, 'NOTE FOR THE SERVICE PROVIDER', 'Soon')
  await page.press('SEND THE REQUEST')
  const call = { p_shipment: 's1', p_blank: false, p: { voyage: '77E', etd: '2026-12-31', note: 'Soon' } }
  expect(calls.last('rpc.fn_booking_send', 'call')).toMatchObject(call)
  expect(mail.mock.calls[0][0]).toBe('/api/shipments/booking')
  expect(page.text()).toContain('Waits until the service provider confirms')
  expect(page.text()).toContain('E-mail sent')
  expect(now.refresh).toHaveBeenCalled()
})

it('sends it blank for the service provider to fill in', async () => {
  db({ 'rpc.fn_booking_send': journey({ booking: asked() }) })
  const page = await card(journey())
  await page.press('REQUEST A BOOKING')
  await page.press('Send it blank')
  expect(boxOf(page, 'VESSEL')).toBeUndefined()
  await page.press('SEND THE REQUEST')
  expect(calls.last('rpc.fn_booking_send', 'call')).toMatchObject({ p_blank: true })
  expect(page.text()).toContain('Waits until the service provider fills in the details')
})

it('takes an answer that came by phone, and says why something is refused', async () => {
  db({ 'rpc.fn_booking_answer': { error: { message: 'A cut-off cannot be after the departure', code: 'BKORD' } } })
  const page = await card(journey({ now: full, booking: asked({ asked: full }) }))
  await page.press('ENTER THE ANSWER')
  await page.press('SAVE THE ANSWER')
  expect(page.text()).toContain('A cut-off cannot be after the departure')
  expect(mail).not.toHaveBeenCalled()
  await page.press('CANCEL')
  expect(page.button('REQUEST AGAIN')).toBeTruthy()
})

it('shows what was requested before when the answer differs, and who gave it', async () => {
  const booking = asked({
    ...{ asked: { ...full, vessel: 'First Ship' }, answered: '2026-12-28T12:00:00Z', changed: true },
    ...{ by_provider: false, remark: 'It is full' },
  })
  const page = await card(journey({ now: full, booking, open: false, may: false }))
  for (const part of ['Answered with other details', 'REQUESTED BEFORE', 'First Ship', 'It is full', 'Entered by the'])
    expect(page.text()).toContain(part)
  expect(page.button('EDIT')).toBeUndefined()
})

it('needs a service provider, and is not there for a shipping request', async () => {
  const page = await card(journey({ provider: null }))
  expect(page.text()).toContain('this shipment has none yet')
  expect(page.button('REQUEST A BOOKING')).toBeUndefined()
  expect((await partOf(JourneyCard, { shipmentId: 's1', journey: null })).text()).toBe('')
})

it('lets the service provider fill in the details, and change them later', async () => {
  const said = mine({ now: full, booking: asked({ answered: '2026-12-28T12:00:00Z' }) })
  db({ 'rpc.fn_booking_answer': said })
  const page = await partOf(Booking, { booking: mine() })
  for (const part of ['(2/CNDYGP-20ST)', 'Cotton', '1200', 'EGALY']) expect(page.text()).toContain(part)
  expect(page.text()).toContain('Fields still empty: 6')
  for (const [k, v] of [
    ['VESSEL', 'Test Star'],
    ['VOYAGE', '77E'],
    ['DOCUMENTS', '2026-12-29T14:30'],
    ['GATE', '2026-12-30T10:00'],
    ['DEPARTURE', '2026-12-31'],
    ['ARRIVAL', '2027-01-20'],
  ])
    await fill(page, k, v)
  await page.press('SEND THE DETAILS')
  expect(calls.last('rpc.fn_booking_answer', 'call')).toMatchObject({ p_shipment: 's1', p: { eta: '2027-01-20' } })
  expect(page.text()).toContain('The details are filled in')
  await page.press('CHANGE THE DETAILS')
  expect(boxOf(page, 'VESSEL')?.value).toBe('Test Star')
})

it('lets the service provider confirm what was asked, as long as it is open', async () => {
  db({ 'rpc.fn_booking_answer': { error: { message: 'This request is closed', code: 'BKORD' } } })
  const page = await partOf(Booking, { booking: mine({ now: full, booking: asked({ asked: full }) }) })
  await page.press('CONFIRM THE BOOKING')
  expect(page.text()).toContain('This request is closed')
  const closed = await partOf(Booking, { booking: mine({ open: false }) })
  expect(closed.button('SEND THE DETAILS')).toBeUndefined()
})

it('lists the requests in the portal with what is to be done', async () => {
  const row = { id: 's1', reference: 'NIL-FIN-OFCL-0001', from_name: 'Nile Foods', module: 'FIN', mot: 'OFCL' }
  const one = {
    ...row,
    sent_at: '2026-12-28T10:00:00Z',
    is_open: true,
    blank: true,
    answered_at: null,
    no: 'NIL-LCND-0001',
  }
  const bookings = [one, { ...one, id: 's2', blank: false }, { ...one, id: 's3', is_open: false }]
  const page = await partOf(BookingList, { bookings: [...bookings, { ...one, id: 's4', answered_at: one.sent_at }] })
  for (const part of [
    'FILL IN THE DETAILS',
    'CONFIRM THE BOOKING',
    'CLOSED',
    'ANSWERED',
    'NIL-FIN-OFCL-0001',
    'NIL-LCND-0001',
  ])
    expect(page.text()).toContain(part)
  expect(page.at.querySelector('a')?.getAttribute('href')).toBe('/portal/bookings/s1')
  const todo = [...page.at.querySelectorAll('a')].find(a => a.textContent === 'FILL IN THE DETAILS')
  expect(todo?.getAttribute('href')).toBe('/portal/bookings/s1')
})

// @vitest-environment jsdom
// STEP 4 until the goods are on board (docs/adr/0062): the ACID number before the booking, the bills, the confirmation, the steps, the drafts.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import JourneyCard from '@/features/shipments/components/detail/JourneyCard'
import Booking from '@/features/shipments/components/portal/Booking'
import { billsFor, firstBills, lackingBills, stepName, typeName } from '@/features/shipments/lib/bills'
import { standOf, type Bill, type Details, type Journey, type MyBooking } from '@/features/shipments/lib/journey'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/shipments' }))

const ACID = '1234567890123456789'
const details: Details = {
  ...{ carrier: null, vessel: 'Test Star', voyage: null, docs: null, gate: null, eta: null, atd: null, ata: null },
  ...{ etd: '2026-12-31T00:00:00+00:00', confirmation: null, loading: null },
}
const parties = [
  { id: 'p1', name: 'Mill A', loading: null },
  { id: 'p2', name: 'Mill B', loading: null },
]
const bill: Bill = {
  ...{ id: 'b1', party: null, name: null, level: 'HOUSE', type: 'ORIGINAL', originals: 3, copies: 2 },
  ...{ draft: null, approved: null, decided: null, note: null },
}
const draft = { path: 't1/bookings/b1/1-draft.pdf', file: 'draft.pdf', at: '2026-12-29T09:00:00Z', no: 1 }
const asked: NonNullable<Journey['booking']> = {
  ...{ asked: null, note: null, sent: '2026-12-28T10:00:00Z', mailed: null, answered: null, remark: null },
  ...{ by_provider: true, changed: false },
}
const confirmed = { ...asked, answered: '2026-12-28T12:00:00Z' }
const shared = {
  ...{ load: 'OFCL', mot: 'OFCL', category: null, route: [], now: details, folder: 't1', side: 'SHIPPER' as const },
  ...{ parties, bills: [] as Bill[], bill_before: null, finished: false, running: true, open: true },
  acids: null as Journey['acids'],
  ucrd: null as Journey['ucrd'],
  lcn: null as Journey['lcn'],
  steps: [
    { code: 'EMPTY_PICKED_UP', on: '2026-12-25T00:00:00+00:00' },
    { code: 'ON_BOARD', on: null },
  ],
  fields: {
    ...{
      mode: 'SEA',
      show: ['vessel', 'etd'],
      need: ['vessel', 'etd'],
      home: false,
      hours: ['docs', 'gate'],
      bill: 'BL',
    },
    ...{ answer: ['confirmation', 'loading'], answer_need: ['confirmation', 'loading'] },
  } satisfies Journey['fields'],
}
const journey = (more: Partial<Journey> = {}): Journey => ({
  ...{ ...shared, may: true, provider: 'Forwarder A', booking: null },
  ...more,
})
const mine = (more: Partial<MyBooking> = {}): MyBooking => ({
  ...{ ...shared, id: 's1', ref: 'NIL-FIN-OFCL-0001', from: 'Nile Foods', equipment: null, cargo: null, goods: [] },
  ...{ booking: asked, acids: [{ party: 'p1', name: 'Mill A', no: ACID }] },
  ...more,
})
let calls: ReturnType<typeof fakeDb>
const db = (answers: Record<string, unknown> = {}) => {
  calls = fakeDb(answers)
  now.db = calls.db
}
beforeEach(() => {
  db()
  document.body.replaceChildren()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ sent: 0 }) }))
})
type Page = Pick<Awaited<ReturnType<typeof partOf>>, 'at' | 'type'>
/** Fills in every box under this heading, one value for each */
const fill = async (page: Page, heading: string, ...values: string[]) => {
  const labels = [...page.at.querySelectorAll('label')].filter(l =>
    l.firstElementChild?.textContent?.startsWith(heading),
  )
  expect(labels.length).toBe(values.length)
  for (const [i, value] of values.entries()) {
    const box = labels[i].querySelector('input,select,textarea')
    box?.setAttribute('data-box', '')
    await page.type(value, '[data-box]')
    box?.removeAttribute('data-box')
  }
}
const card = async (j: Journey) => {
  const page = await partOf(JourneyCard, { shipmentId: 's1', journey: j })
  await page.unfold()
  return page
}
const choose = async (page: Page, file: File) => {
  const box = page.at.querySelector<HTMLInputElement>('input[type=file]')!
  Object.defineProperty(box, 'files', { value: [file], configurable: true })
  Object.defineProperty(box, 'value', { value: '', writable: true })
  await act(async () => void box.dispatchEvent(new Event('change', { bubbles: true })))
}

it('asks for the ACID number of each shipper before a booking is requested', async () => {
  const acids = [
    { party: 'p1', name: 'Mill A', no: ACID },
    { party: 'p2', name: 'Mill B', no: null },
  ]
  db({ 'rpc.fn_booking_acid_save': journey({ acids: acids.map(a => ({ ...a, no: ACID })) }) })
  const page = await card(journey({ acids }))
  expect(page.text()).toContain('Fill in the ACID number before the booking is requested.')
  expect(page.button('REQUEST A BOOKING')).toBeUndefined()
  await fill(page, 'Mill B', '12')
  expect(page.button('SAVE THE ACID NUMBER')?.disabled).toBe(true)
  await fill(page, 'Mill B', '9876543210 987654321')
  await page.press('SAVE THE ACID NUMBER')
  expect(calls.last('rpc.fn_booking_acid_save', 'call')).toEqual({
    ...{ p_shipment: 's1', p: { p1: ACID, p2: '9876543210987654321' } },
  })
  expect(page.button('REQUEST A BOOKING')).toBeTruthy()
  await page.press('CHANGE THE ACID NUMBER')
  expect(page.button('SAVE THE ACID NUMBER')).toBeTruthy()
})

it('takes one ACID for all shippers, or one for each, where both are possible', async () => {
  const parties = ['A', 'B'].map(x => ({ id: `p${x}`, name: `Mill ${x}`, loading: null }))
  const each = parties.map(p => ({ party: p.id, name: p.name, no: null }))
  const shared = [{ party: null, name: null, no: ACID }]
  db({ 'rpc.fn_booking_acid_save': journey({ parties, acids: shared, acid_shared: 'ON' }) })
  const page = await card(journey({ parties, acids: each, acid_shared: 'MAY' }))
  const pick = (words: string) =>
    act(async () =>
      [...page.at.querySelectorAll('label')]
        .find(l => l.textContent === words)!
        .querySelector('input')!
        .click(),
    )
  await pick('One ACID for all shippers')
  await fill(page, 'ACID NUMBER', ACID)
  await page.press('SAVE THE ACID NUMBER')
  expect(calls.last('rpc.fn_booking_acid_save', 'call')).toEqual({ p_shipment: 's1', p: { '': ACID } })
  expect(page.text()).toContain('One ACID for all shippers')
  expect(page.button('REQUEST A BOOKING')).toBeTruthy()
  await page.press('CHANGE THE ACID NUMBER')
  await pick('One ACID for each shipper')
  await fill(page, 'Mill B', ACID)
  await page.press('SAVE THE ACID NUMBER')
  expect(calls.last('rpc.fn_booking_acid_save', 'call')).toEqual({ p_shipment: 's1', p: { pA: '', pB: ACID } })
})

it('leaves no choice where each shipper needs its own ACID', async () => {
  const page = await card(journey({ acids: [{ party: 'p1', name: 'Mill A', no: null }], acid_shared: null }))
  expect(page.text()).not.toContain('One ACID for all shippers')
})

it('asks for the UCRD number of an export before a booking is requested', async () => {
  db({ 'rpc.fn_booking_ucrd_save': journey({ ucrd: { no: ACID } }) })
  const page = await card(journey({ ucrd: { no: null } }))
  expect(page.text()).toContain('Fill in the UCRD number before the booking is requested.')
  expect(page.button('REQUEST A BOOKING')).toBeUndefined()
  await fill(page, 'UCRD NUMBER', ACID)
  await page.press('SAVE THE UCRD NUMBER')
  expect(calls.last('rpc.fn_booking_ucrd_save', 'call')).toEqual({ p_shipment: 's1', p_no: ACID })
  expect(page.button('REQUEST A BOOKING')).toBeTruthy()
  expect(page.button('CHANGE THE UCRD NUMBER')).toBeTruthy()
})

it('shows the number the app gave a shipment at home, for the Logistics team and the service provider', async () => {
  const page = await card(journey({ lcn: 'NIL-LCND-0001' }))
  expect(page.text()).toContain('NIL-LCND-0001')
  expect(page.button('REQUEST A BOOKING')).toBeTruthy()
  const portal = await partOf(Booking, { booking: mine({ acids: null, lcn: 'NIL-LCND-0001' }) })
  expect(portal.text()).toContain('LOCAL CONSIGNMENT NUMBER DOCUMENT (LCND)')
  expect(portal.text()).toContain('NIL-LCND-0001')
})

it('requests one bill for each shipper, with its originals and copies', async () => {
  db({ 'rpc.fn_booking_send': journey({ booking: asked }) })
  const page = await card(journey())
  await page.press('REQUEST A BOOKING')
  expect(page.text()).toContain('Fields still empty: 4')
  await fill(page, 'MBL OR HBL', 'HOUSE')
  await page.press('One bill for each shipper')
  await fill(page, 'TYPE', 'ORIGINAL', 'TELEX')
  await fill(page, 'NUMBER OF ORIGINALS', '3', '0')
  await fill(page, 'NUMBER OF COPIES', '2', '1')
  await page.press('SEND THE REQUEST')
  expect(calls.last('rpc.fn_booking_send', 'call')).toMatchObject({
    p: {
      bills: [
        { party: 'p1', level: 'HOUSE', type: 'ORIGINAL', originals: '3', copies: '2' },
        { party: 'p2', level: 'HOUSE', type: 'TELEX', originals: '0', copies: '1' },
      ],
    },
  })
})

it('takes the confirmation number and the loading date of each shipper from the service provider', async () => {
  const done = parties.map(p => ({ ...p, loading: '2026-12-27T00:00:00+00:00' }))
  db({ 'rpc.fn_booking_answer': mine({ booking: confirmed, parties: done }) })
  const page = await partOf(Booking, { booking: mine() })
  expect(page.text()).toContain(ACID)
  expect(page.text()).toContain('Fields still empty: 3')
  await fill(page, 'BOOKING CONFIRMATION NUMBER', 'BK-77')
  await fill(page, 'Mill A', '2026-12-27')
  await fill(page, 'Mill B', '2026-12-28')
  await page.press('SEND THE DETAILS')
  expect(calls.last('rpc.fn_booking_answer', 'call')).toMatchObject({
    p: { confirmation: 'BK-77', loadings: { p1: '2026-12-27', p2: '2026-12-28' } },
  })
  expect(page.text()).toContain('EXPECTED LOADING DATE')
  expect(page.text()).toContain('Dec 27, 2026')
})

it('lets the service provider fill in each step until the goods are loaded, and send the draft', async () => {
  const at = mine({ booking: confirmed, bills: [bill] })
  const put = { ...at, bills: [{ ...bill, draft }] }
  db({ 'rpc.fn_booking_step': at, 'rpc.fn_booking_draft': put, 'storage.upload': {} })
  const page = await partOf(Booking, { booking: at })
  await page.type('2026-12-29', 'input[aria-label="Loaded on the vessel"]')
  await act(async () =>
    [...page.at.querySelectorAll('button')].filter(b => b.textContent === 'SAVE' && !b.disabled)[0].click(),
  )
  expect(calls.last('rpc.fn_booking_step', 'call')).toEqual({
    p_shipment: 's1',
    p_code: 'ON_BOARD',
    p_on: '2026-12-29',
  })
  expect(page.text()).toContain('No draft was sent yet')
  await choose(page, new File(['x'], 'my draft.pdf', { type: 'application/pdf' }))
  const sent = calls.last('rpc.fn_booking_draft', 'call') as { p_path: string }
  expect(sent).toMatchObject({ p_bill: 'b1', p_name: 'my draft.pdf' })
  expect(sent.p_path).toMatch(/^t1\/bookings\/b1\/\d+-my_draft\.pdf$/)
  expect(page.text()).toContain('The draft waits for the approval of the Logistics team')
  expect(page.button('APPROVE THE DRAFT')).toBeUndefined()
})

it('lets the Logistics team approve a draft, or send it back with what has to be corrected', async () => {
  const waits = journey({ booking: confirmed, bills: [{ ...bill, draft }] })
  const back = { ...bill, draft, approved: false, decided: '2026-12-29T10:00:00Z', note: 'The weight is wrong' }
  db({ 'rpc.fn_booking_draft_decide': { ...waits, bills: [back] } })
  const page = await card(waits)
  await page.press('SEND BACK')
  expect(page.button('SEND BACK')?.disabled).toBe(true)
  await fill(page, 'WHAT HAS TO BE CORRECTED', 'The weight is wrong')
  await page.press('SEND BACK')
  expect(calls.last('rpc.fn_booking_draft_decide', 'call')).toEqual({
    ...{ p_bill: 'b1', p_ok: false, p_note: 'The weight is wrong' },
  })
  for (const part of ['The draft has to be corrected', 'The weight is wrong', 'SEND A NEW DRAFT'])
    expect(page.text()).toContain(part)

  const good = { ...bill, draft, approved: true, decided: '2026-12-29T10:00:00Z' }
  db({ 'rpc.fn_booking_draft_decide': { ...waits, bills: [good], finished: true } })
  const next = await card(waits)
  await next.press('APPROVE THE DRAFT')
  expect(next.text()).toContain('The draft is approved')
  expect(next.text()).toContain('STEP 4 is finished')
  expect(next.at.querySelector('input[type=file]')).toBeNull()
})

it('opens the file of a draft, and says why a file or a step is refused', async () => {
  const open = vi.fn()
  vi.stubGlobal('open', open)
  const waits = journey({ booking: confirmed, bills: [{ ...bill, draft }] })
  db({ 'storage.createSignedUrl': { signedUrl: 'https://files.test/draft' } })
  const page = await card(waits)
  await page.press('draft.pdf (1)')
  expect(open).toHaveBeenCalledWith('https://files.test/draft', '_blank', 'noopener')
  db({ 'storage.createSignedUrl': { error: { message: 'gone' } }, 'storage.upload': { error: { message: 'too big' } } })
  await page.press('draft.pdf (1)')
  expect(page.text()).toContain('gone')
  await choose(page, new File(['x'], 'a.pdf'))
  expect(page.text()).toContain('too big')
  expect(calls.last('rpc.fn_booking_draft', 'call')).toBeUndefined()
})

it('starts the bills from what was asked before, or from what the shipment knew', () => {
  expect(firstBills({ bills: [bill], bill_before: null })[0]).toMatchObject({ level: 'HOUSE', originals: '3' })
  const [was] = firstBills({ bills: [], bill_before: { type: 'TELEX', originals: null } })
  expect(was).toMatchObject({ party: null, type: 'TELEX', originals: '' })
  expect(lackingBills([was])).toBe(3)
  expect(billsFor(true, parties, [was]).map(b => b.party)).toEqual(['p1', 'p2'])
  expect(billsFor(false, parties, [{ ...was, party: 'p1' }])).toHaveLength(1)
})

it('names the steps and types, and where the fourth step stands', () => {
  expect(stepName('ON_BOARD', 'AIR')).toBe('Loaded on the aircraft')
  expect(typeName('EAWB')).toBe('Electronic air waybill (e-AWB)')
  expect(typeName('X')).toBe('X')
  const said = (more: Partial<Journey>) => standOf(journey(more)).said
  expect(said({ finished: true, booking: confirmed })).toBe('Loaded, and the drafts are approved')
  expect(said({ booking: confirmed })).toBe('The booking is confirmed')
})

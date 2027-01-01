// @vitest-environment jsdom
// THE COMPARISON of the quotes of a tender (docs/adr/0042): the better rate, the offer that is sent, and the decision.
import { beforeEach, expect, it, vi } from 'vitest'
import ComparisonForm from '@/features/shipments/components/comparison/ComparisonForm'
import {
  countedFor,
  selectedAtFirst,
  waits,
  type ComparedOffer,
  type Comparison,
  type Sent,
} from '@/features/shipments/lib/comparison'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

const offer = (provider: string, more: Partial<ComparedOffer> = {}): ComparedOffer => ({
  ...{ provider, provider_name: `Forwarder ${provider}`, carrier: 'K', carrier_name: 'Line K', ref: `Q-${provider}` },
  ...{ late: false, currency: 'USD', days: 21, free: 14, departs: '2027-01-02', until: '2027-02-01', expired: false },
  ...{ total: 900, compared: 45000, rate: false, time: false },
  types: [{ code: 'CNDYGP-20ST', basis: 'CONTAINER', amount: 45000, counts: true, lowest: false }],
  ...more,
})
const cheap = offer('A', { rate: true })
const fast = offer('B', { ...{ currency: 'EUR', total: 1000, compared: 55000, days: 12, time: true } })
const sent = (more: Partial<Sent> = {}): Sent => ({
  ...{ id: 'c1', status: 'SENT', provider: 'B', provider_name: 'Forwarder B', carrier: 'K', carrier_name: 'Line K' },
  ...{
    note: 'Faster',
    sent: '2026-12-27T10:00:00Z',
    mailed: null,
    by: 'Nadia',
    decided: null,
    decider: null,
    reason: null,
  },
  ...more,
})
const comparison = (more: Partial<Comparison> = {}): Comparison => ({
  ...{ id: 't1', no: 'NIL-TND-0001', open: true, due: '2020-01-01T00:00:00Z', missing: [], rates_on: '2026-12-22' },
  shipment: { id: 's1', ref: 'NIL-SRQ-0001', module: 'FIN', mot: 'OFCL', incoterm: 'FOB', m3: 7.5, kg: 1200 },
  services: [{ item: 'FRT', name: 'Freight', names: null }],
  ...{ offers: [cheap, fast], may: true, decide: false, why: null, history: [] },
  ...more,
})
const db = (answers: Record<string, unknown> = {}) => {
  const fake = fakeDb(answers)
  backend.is = fake.db
  return fake.calls
}
beforeEach(() => void db())

it('starts with the better rate, or with what was sent', () => {
  expect(selectedAtFirst(comparison())).toBe('A K')
  expect(selectedAtFirst(comparison({ history: [sent()] }))).toBe('B K')
  expect(selectedAtFirst(comparison({ history: [sent({ status: 'REFUSED' })] }))).toBe('A K')
  expect(selectedAtFirst(comparison({ offers: [fast] }))).toBe('')
})

it('waits for the quotes that may still come', () => {
  const now = new Date('2026-12-27T12:00:00Z')
  const later = '2026-12-28T00:00:00Z'
  expect(waits(comparison({ missing: ['Forwarder C'], due: later }), now)).toBe(true)
  expect(waits(comparison({ missing: ['Forwarder C'] }), now)).toBe(false)
  expect(waits(comparison({ due: later }), now)).toBe(false)
})

it('says for which volume or weight the steps were counted', () => {
  const by = (basis: 'M3' | 'KG', shipment = comparison().shipment) =>
    countedFor(comparison({ shipment, offers: [offer('A', { types: [{ ...cheap.types[0]!, basis }] })] }))
  expect(countedFor(comparison())).toBe('')
  expect(by('M3')).toBe('7.5 CBM')
  expect(by('KG')).toBe('1,200 KGM')
  expect(by('KG', { ...comparison().shipment, kg: null })).toBe('For one kilogram')
  expect(by('M3', { ...comparison().shipment, m3: null })).toBe('For one cubic metre')
})

it('asks why an offer without the better rate is selected, and sends it', async () => {
  const post = vi.fn(async () => Response.json({ sent: 2 }))
  vi.stubGlobal('fetch', post)
  const calls = db({ 'rpc.fn_tender_compare_send': comparison({ may: false, history: [sent()] }) })
  const page = await partOf(ComparisonForm, { comparison: comparison() })
  expect(page.text()).toContain('BETTER RATE')
  expect(page.text()).toContain('BETTER TRANSIT TIME')
  expect(page.text()).toContain('Prices compared in EGP')
  expect(page.text()).toContain('55,000.00 EGP1,000.00 EUR')
  expect(page.button('SEND FOR APPROVAL')?.disabled).toBe(false)
  page.at.querySelectorAll<HTMLInputElement>('input[type=radio]')[1]!.click()
  await page.fill('WHY THIS OFFER', ' ')
  expect(page.button('SEND FOR APPROVAL')?.disabled).toBe(true)
  expect(page.text()).toContain('This offer does not have the better rate')
  await page.fill('WHY THIS OFFER', 'Faster')
  await page.press('SEND FOR APPROVAL')
  expect(calls.at(-1)?.value).toEqual({ p_tender: 't1', p_provider: 'B', p_carrier: 'K', p_note: 'Faster' })
  expect(page.text()).toContain('Waits for approval')
  expect(page.text()).toContain('E-mail sent')
  expect(post.mock.calls[0]).toMatchObject(['/api/shipments/comparison', { method: 'POST', body: '{"tender":"t1"}' }])
  expect(page.button('SEND FOR APPROVAL')).toBeUndefined()
})

it.each([
  ['nobody got it', async () => Response.json({ sent: 0 })],
  ['the server refuses', async () => new Response('', { status: 503 })],
  ['there is no connection', async () => Promise.reject(new Error('offline'))],
])('says that no e-mail was sent when %s; the notice stands in the app', async (_, fetch) => {
  vi.stubGlobal('fetch', vi.fn(fetch))
  db({ 'rpc.fn_tender_compare_send': comparison({ may: false, history: [sent()] }) })
  const page = await partOf(ComparisonForm, { comparison: comparison() })
  await page.press('SEND FOR APPROVAL')
  expect(page.text()).toContain('No e-mail was sent. The comparison stands on the page APPROVALS.')
})

it('is decided by another person: a refusal needs a reason, and what the database refuses is told', async () => {
  const open = comparison({ may: false, decide: true, history: [sent()] })
  const calls = db({ 'rpc.fn_tender_decide': { error: { message: 'This quote is not valid any more' } } })
  const page = await partOf(ComparisonForm, { comparison: open })
  expect(page.button('REFUSE')?.disabled).toBe(true)
  await page.press('APPROVE')
  expect(calls.at(-1)?.value).toEqual({ p_comparison: 'c1', p_ok: true, p_note: '' })
  expect(page.at.querySelector('[role=alert]')?.textContent).toContain('This quote is not valid any more')
  const refused = sent({ status: 'REFUSED', decided: '2026-12-27T11:00:00Z', decider: 'Omar', reason: 'Too dear' })
  db({ 'rpc.fn_tender_decide': comparison({ history: [refused] }) })
  await page.fill('REASON', 'Too dear')
  await page.press('REFUSE')
  expect(page.text()).toContain('RefusedForwarder B')
  expect(page.text()).toContain('Too dear')
})

it('tells who may not decide, and what is missing', async () => {
  const own = await partOf(ComparisonForm, { comparison: comparison({ may: false, why: 'OWN', history: [sent()] }) })
  expect(own.text()).toContain('another person has to approve it')
  const early = comparison({ missing: ['Forwarder C'], due: '2999-01-01T00:00:00Z' })
  const page = await partOf(ComparisonForm, { comparison: early })
  expect(page.text()).toContain('No quote yet: Forwarder C')
  expect(page.button('SEND FOR APPROVAL')?.disabled).toBe(true)
  const none = await partOf(ComparisonForm, { comparison: comparison({ offers: [] }) })
  expect(none.text()).toContain('No quote yet')
  const odd = offer('C', {
    compared: null,
    types: [{ ...cheap.types[0]!, amount: null }],
    late: true,
    expired: true,
    free: null,
  })
  const text = (await partOf(ComparisonForm, { comparison: comparison({ offers: [odd] }) })).text()
  for (const part of ['No exchange rate', 'LATE', 'EXPIRED']) expect(text).toContain(part)
})

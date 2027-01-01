// @vitest-environment jsdom
// The quote of a service provider in its portal (docs/adr/0040): nothing may be missing, and it is sent once.
import { act } from 'react'
import { expect, it, vi } from 'vitest'
import Request from '@/features/shipments/components/portal/Request'
import { key, missing, priceKey, quoteOf, type MyTender, type QuoteForm } from '@/features/shipments/lib/quote'
import { buildMail } from '@/features/signup/lib/mailTexts'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'
import { VEHICLES } from './support/vehicles'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('@/shared/ui/CurrencySelect', () => ({ default: () => null }))

const request = (more: Partial<MyTender> = {}): MyTender => ({
  ...{ id: 't1', no: 'NIL-TND-0001', from: 'Nile Foods', module: 'FIN', mot: 'OFCL', incoterm: 'FOB', abroad: true },
  ...{ sent: '2026-12-27T10:00:00Z', due: '2026-12-28T10:00:00Z', hours: 24, open: true, choice: 'PROVIDER' },
  ...{
    ref: null,
    answered: null,
    late: false,
    result: null,
    cargo: { kg: 900, m3: null, packages: 4, containers: 1, size: null },
  },
  route: [{ point: 'POL', place: 'CNSHA' }],
  goods: [{ name: 'Cotton', qty: 5, uom: 'KG' }],
  services: [
    { item: 'FRT', name: 'Freight', names: null, freight: true },
    { item: 'INS', name: 'Insurance', names: null, freight: false },
  ],
  types: [
    { code: 'CNDYGP-20ST', basis: 'CONTAINER' },
    { code: 'CNDYGP-40HC', basis: 'CONTAINER' },
  ],
  carriers: [
    { id: 'K1', name: 'Line K1' },
    { id: 'K2', name: 'Line K2' },
  ],
  offers: [],
  ...more,
})
const offer = (n: number, carrier: string): QuoteForm => ({
  ...{ [key(n, 'carrier')]: carrier, [key(n, 'departs')]: '2027-01-02', [key(n, 'days')]: '21', [key(n, 'free')]: '0' },
  ...{ [key(n, priceKey('FRT', 'CNDYGP-20ST'))]: '900', [key(n, priceKey('FRT', 'CNDYGP-40HC'))]: '1500' },
  [key(n, priceKey('INS'))]: '50.5',
})
const whole: QuoteForm = { ref: ' Q-1 ', currency: 'USD', until: '2027-01-20', ...offer(0, 'K1') }

it('counts every empty box, of each carrier that is offered', () => {
  expect(missing(request(), {})).toHaveLength(10)
  expect(missing(request({ abroad: false }), {})).toHaveLength(9)
  expect(missing(request(), whole)).toEqual([])
  expect(missing(request(), { ...whole, ref: '  ' })).toEqual(['ref'])
  expect(missing(request(), { ...whole, ...offer(1, 'K2'), [key(1, 'days')]: '' })).toEqual([key(1, 'days')])
})

it('sends a price for each equipment type of the freight, and one for another service', () => {
  expect(quoteOf(request(), whole)).toEqual({
    ...{ ref: 'Q-1', currency: 'USD', until: '2027-01-20' },
    offers: [
      {
        ...{ carrier: 'K1', departs: '2027-01-02', days: '21', free: '0' },
        prices: { FRT: { 'CNDYGP-20ST': '900', 'CNDYGP-40HC': '1500' }, INS: '50.5' },
      },
    ],
  })
})

const button = (at: HTMLElement) => [...at.querySelectorAll('button')].find(b => b.textContent === 'SUBMIT THE QUOTE')
it('cannot be submitted while a field is empty', async () => {
  backend.is = fakeDb({ 'rpc.fn_vehicles': VEHICLES }).db
  const page = await partOf(Request, { request: request() })
  expect(button(page.at)?.disabled).toBe(true)
  expect(page.at.textContent).toContain('Fields still empty: 10')
  expect(page.at.textContent).toContain('GROSS WEIGHT (KG)')
  const carrier = page.at.querySelector('select')!
  await act(async () => {
    carrier.value = 'K1'
    carrier.dispatchEvent(new Event('change', { bubbles: true }))
  })
  // the boxes of this carrier open, and the choice of a second one without the first
  expect(page.at.textContent).toContain('Dry freight · 20 ft standard · 22G1')
  expect([...page.at.querySelectorAll('select')[1]!.options].map(o => o.textContent)).toEqual(['—', 'Line K2'])
})

it('shows what was sent, or that the request is closed', async () => {
  const sent = await partOf(Request, { request: request({ ref: 'Q-1', answered: '2026-12-29T10:00:00Z', late: true }) })
  expect(sent.at.textContent).toContain('Quote sentQ-1')
  expect(sent.at.textContent).toContain('After the time to respond')
  const closed = await partOf(Request, { request: request({ open: false }) })
  expect(closed.at.textContent).toContain('This request is closed.')
  expect(button(closed.at)).toBeUndefined()
})

it('writes the e-mail of a request with its number and its time', () => {
  const mail = buildMail('tender', 'fr', {
    company: 'Nile Foods',
    number: 'NIL-TND-0001',
    until: '2026-12-28 10:00 UTC',
    link: 'https://x/y',
  })
  for (const part of ['Nile Foods', 'NIL-TND-0001', '2026-12-28 10:00 UTC', 'https://x/y'])
    expect(mail.text).toContain(part)
})

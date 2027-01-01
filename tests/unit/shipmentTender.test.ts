// @vitest-environment jsdom
// THE TENDER (docs/adr/0039): the contract, tariff or spot quote of each service, and tenders for up to five service providers.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import PartnerModes from '@/features/partners/components/routes/PartnerModes'
import type { PartnerModel } from '@/features/partners/components/usePartner'
import TenderCard from '@/features/shipments/components/detail/TenderCard'
import {
  rateForm,
  pricesSaid,
  ratesOf,
  standing,
  tenderKey,
  type RatedService,
  type ShipmentTender,
  type Tender,
} from '@/features/shipments/lib/tender'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => '/shipments/s1' }))

const rate = (contract: string, own = true): RatedService['rates'][number] => ({
  ...{ way: own ? 'CONTRACT' : 'TARIFF', contract, own, party: 'Party ' + contract, no: 'N-' + contract, until: null },
  prices: own ? [{ price: 1500, currency: 'EGP', basis: 'CONTAINER', feet: 40 }] : null,
})
const service = (item: string, more: Partial<RatedService> = {}): RatedService => ({
  ...{
    item,
    name: 'Name ' + item,
    names: null,
    way: null,
    contract: null,
    used: null,
    tender: null,
    assigned: null,
    rates: [],
    move: 'POL',
  },
  ...more,
})
const used = (contract: string) => ({
  ...{ way: 'CONTRACT' as const, contract, used: { party: 'Party ' + contract, no: null, until: null } },
})
const record = (more: Partial<ShipmentTender> = {}): ShipmentTender => ({
  ...{ may: true, ready: true, mot: 'OFCL', services: [service('A')], tenders: [], providers: [] },
  ...{ carriers: [], types: [] },
  ...more,
})
const tender = (no: string, open: boolean, more: Partial<Tender> = {}): Tender => ({
  ...{ id: 'id ' + no, no, open, at: '2026-12-27T10:00:00Z', by: 'Mona' },
  ...{ services: [{ item: 'A', name: 'Name A', names: null }], providers: ['Sea One', 'Sea Two'] },
  ...{
    sent: null,
    due: null,
    hours: null,
    choice: null,
    compared: null,
    freight: true,
    types: [],
    preferred: [],
    asked: [],
  },
  ...more,
})
let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb({})
  backend.is = server.db
})

it('starts from the own contract, the only tariff or a spot quote, and lets a person choose among several tariffs', () => {
  const t = record({
    services: [
      service('A', { rates: [rate('t', false), rate('c')] }),
      service('B', { rates: [rate('t', false)] }),
      service('C', { rates: [rate('t', false), rate('u', false)] }),
      service('D'),
      service('E', { way: 'SPOT', rates: [rate('c')] }),
      service('F', used('old')),
    ],
  })
  expect(rateForm(t)).toEqual({ A: 'c', B: 't', C: '', D: 'SPOT', E: 'SPOT', F: 'old' })
  // a contract that has run out since stays on offer where it is used
  expect(ratesOf(t.services[5]).map(r => r.contract)).toEqual(['old'])
  expect(tenderKey(t)).toBe('OFCL A B C D E F')
})

it('takes the only rate, and leaves the choice between several to a person', () => {
  const start = (...rates: ReturnType<typeof rate>[]) => rateForm(record({ services: [service('A', { rates })] })).A
  expect(start(rate('a'))).toBe('a')
  expect(start(rate('a'), rate('b', false))).toBe('a')
  expect(start(rate('a'), rate('b'))).toBe('')
})

it('shows the services under their node, and a percentage as a percentage', async () => {
  const price = { price: 0.1, currency: 'EGP', basis: 'VALUE_PCT', feet: null }
  const insurance = { ...rate('i'), prices: [price] }
  expect(pricesSaid(insurance)).toBe('0.1 %')
  expect(pricesSaid(rate('t', false))).toBe('')
  const truck = (code: string) => ({ price: 3000, currency: 'EGP', basis: 'TRUCK', feet: null, code })
  expect(pricesSaid({ ...rate('t'), prices: [truck('PUEGTM-SC42'), truck('TRGCDV-AX03')] })).toBe(
    'PUEGTM-SC42 3,000 EGP, TRGCDV-AX03 3,000 EGP',
  )
  expect(pricesSaid({ ...rate('t'), prices: Array(5).fill(truck('PUEGTM-SC42')) })).toBe('PUEGTM-SC42 3,000 EGP … (5)')
  const at = (move: string, item: string) => service(item, { move, name: 'Handling Fees', way: 'SPOT' })
  const page = await card(
    record({ services: [at('POD', 'A'), at('POL', 'B'), { ...at('ALL', 'C'), ...used('i'), rates: [insurance] }] }),
  )
  const nodes = [...page.at.querySelectorAll('[aria-label="PORT OF LOADING (POL)"] [role="group"]')]
  expect(nodes.map(n => n.getAttribute('aria-label'))).toEqual(['Handling Fees'])
  expect(page.at.textContent).toMatch(/PORT OF LOADING.*PORT OF DISCHARGE.*THE WHOLE SHIPMENT.*0\.1 %/)
})

it('says where the shipment stands', () => {
  const spot = service('A', { way: 'SPOT' })
  expect(standing(record({ services: [] }))).toMatch(/needs no service/)
  expect(standing(record())).toMatch(/^Choose a contract/)
  expect(standing(record({ services: [service('A', used('c'))] }))).toMatch(/goes to STEP 3/)
  expect(standing(record({ services: [spot] }))).toMatch(/^Tender the services/)
  expect(standing(record({ services: [{ ...spot, tender: 'NIL-TND-0001' }] }))).toMatch(/are in a tender/)
})

const card = async (first: ShipmentTender) => {
  const page = await partOf(TenderCard, { shipmentId: 's1', tender: first })
  for (const box of page.at.querySelectorAll<HTMLElement>('[title="Expand"]')) await act(async () => box.click())
  return page
}
const button = (at: Element, name: string) => {
  const found = [...at.querySelectorAll('button')].find(b => b.textContent === name)
  if (!found) throw new Error(`No button "${name}" in ${at.textContent}`)
  return found
}
const press = (at: Element, name: string) => act(async () => button(at, name).click())

it('sends the rates, then makes and cancels a tender', async () => {
  const providers = ['1', '2', '3', '4', '5', '6'].map(id => ({
    id,
    name: 'Sea ' + id,
    roles: ['LSP'],
    set: id !== '6',
  }))
  const spot = record({
    services: [service('A', { way: 'SPOT' }), service('B', { ...used('c'), rates: [rate('c')] })],
    providers,
  })
  const page = await card(record({ services: [service('A'), service('B', { rates: [rate('c')] })], providers }))
  expect(page.at.textContent).not.toContain('TENDER NUMBERS')
  server.answers['rpc.fn_shipment_rates_save'] = spot
  await press(page.at, 'CHOOSE THE RATES')
  await press(page.at, 'SAVE')
  expect(server.last('rpc.fn_shipment_rates_save', 'call')).toEqual({ p_shipment: 's1', p: { A: 'SPOT', B: 'c' } })
  expect(page.at.textContent).toContain('1,500 EGP')

  // the second part knows it at once
  await press(page.at, 'CREATE A TENDER')
  const ticks = () => [...page.at.querySelectorAll<HTMLInputElement>('[aria-label="SERVICE PROVIDERS"] input')]
  expect(page.at.textContent).toContain('Its modes of transport are not set yet')
  for (const n of [1, 0, 2, 3, 4]) await act(async () => ticks()[n].click())
  expect(ticks()[5].disabled).toBe(true)
  const made = { ...spot, services: [{ ...spot.services[0], tender: 'NIL-TND-0001' }, spot.services[1]] }
  server.answers['rpc.fn_tender_create'] = { ...made, tenders: [tender('NIL-TND-0001', true)] }
  await press(page.at, 'SAVE')
  expect(server.last('rpc.fn_tender_create', 'call')).toEqual({
    ...{ p_shipment: 's1', p_items: ['A'], p_providers: ['2', '1', '3', '4', '5'] },
  })
  expect(page.at.textContent).toContain('Sea One, Sea Two')

  server.answers['rpc.fn_tender_cancel'] = { ...spot, tenders: [tender('NIL-TND-0001', false)] }
  await press(page.at, 'CANCEL THE TENDER')
  await press(page.at, 'NO')
  await press(page.at, 'CANCEL THE TENDER')
  await press(page.at, 'YES')
  expect(server.last('rpc.fn_tender_cancel', 'call')).toEqual({ p_shipment: 's1', p_tender: 'id NIL-TND-0001' })
  expect(page.at.textContent).toContain('CANCELLED')
  expect(button(page.at, 'CREATE A TENDER')).toBeTruthy()
})

it('shows a reader what was decided and nothing to press', async () => {
  const page = await card(
    record({
      may: false,
      services: [service('A', { way: 'SPOT', tender: 'X' }), service('B', { rates: [rate('t', false)] })],
      tenders: [tender('X', true)],
    }),
  )
  expect(page.at.textContent).toContain('Not decided yet')
  expect([...page.at.querySelectorAll('button')].filter(b => b.textContent)).toEqual([])
})

const tick = (root: HTMLElement, name: string) =>
  act(async () =>
    [...root.querySelectorAll('label')]
      .find(l => l.textContent?.includes(name))!
      .querySelector('input')!
      .click(),
  )
const ready = (more: Partial<Tender> = {}) =>
  record({
    services: [service('A', { way: 'SPOT', tender: 'X' })],
    tenders: [tender('X', true, more)],
    carriers: ['K1', 'K2', 'K3', 'K4'].map(id => ({ id, name: 'Line ' + id })),
    types: [
      { code: 'CNDYGP-20ST', basis: 'CONTAINER', usual: false },
      { code: 'CNDYGP-40HC', basis: 'CONTAINER', usual: true },
    ],
  })
it('sends a tender: up to three carriers, the equipment types and the hours, then the e-mail', async () => {
  const mail = vi.fn(async () => Response.json({ ok: true, sent: [] as string[] }))
  vi.stubGlobal('fetch', mail)
  const page = await card(ready())
  await press(page.at, 'SEND THE REQUEST FOR A SPOT QUOTE')
  for (const k of ['Line K1', 'Line K2', 'Line K3']) await tick(page.at, k)
  const fourth = [...page.at.querySelectorAll('label')].find(l => l.textContent?.includes('Line K4'))!
  expect(fourth.querySelector('input')!.disabled).toBe(true)
  await tick(page.at, 'CNDYGP-20ST')
  await tick(page.at, '48 hours')
  const asked = { id: 'p1', name: 'Sea One', mailed: null, ref: null, answered: null, late: false, offers: [] }
  server.answers['rpc.fn_tender_send'] = ready({
    ...{ sent: '2026-12-27T10:00:00Z', due: '2026-12-29T10:00:00Z', hours: 48, choice: 'LOGISTICS' },
    ...{ preferred: ['Line K1'], types: [{ code: 'CNDYGP-20ST', basis: 'CONTAINER' }], asked: [asked] },
  })
  await press(page.at, 'SEND TO THE SERVICE PROVIDERS')
  expect(server.last('rpc.fn_tender_send', 'call')).toEqual({
    ...{ p_shipment: 's1', p_tender: 'id X', p_choice: 'LOGISTICS', p_carriers: ['K1', 'K2', 'K3'] },
    ...{ p_hours: 48, p_types: ['CNDYGP-40HC', 'CNDYGP-20ST'] },
  })
  expect(mail).toHaveBeenCalledWith('/api/shipments/tender', expect.objectContaining({ method: 'POST' }))
  expect(page.at.textContent).toContain('In the portal, no e-mail sent')
  await press(page.at, 'SEND THE E-MAIL AGAIN')
  expect(page.at.textContent).toContain('No e-mail was sent.')
  mail.mockResolvedValueOnce(Response.json({ ok: true, sent: ['p1'] }))
  await press(page.at, 'SEND THE E-MAIL AGAIN')
  expect(page.at.textContent).toContain('E-mail sent')
  expect(page.at.textContent).not.toContain('In the portal, no e-mail sent')
  vi.unstubAllGlobals()
})

it('leaves the carriers to the service provider, and shows the quote that came', async () => {
  const offer = {
    ...{ carrier: 'Line K1', type: 'CNDYGP-20ST', total: 900, currency: 'USD', days: 21, free: 14 },
    ...{ departs: '2027-01-02', until: '2027-01-20' },
    lines: [{ type: 'Freight', item: 'A', amount: 900, basis: 'CONTAINER' as const }],
  }
  const page = await card(
    ready({
      ...{ sent: '2026-12-27T10:00:00Z', due: '2026-12-27T18:00:00Z', hours: 8, choice: 'PROVIDER' },
      asked: [
        {
          ...{ id: 'p1', name: 'Sea One', mailed: '2026-12-27T10:00:00Z', ref: 'Q-7', late: true, offers: [offer] },
          answered: '2026-12-27T19:00:00Z',
        },
      ],
    }),
  )
  for (const words of ['The service provider selects up to 3', 'Q-7', 'LATE', '900 USD', 'COMPARE THE QUOTES'])
    expect(page.at.textContent).toContain(words)
  expect(page.at.textContent).not.toContain('SEND THE E-MAIL AGAIN')
})

const modes = async (answer: unknown) => {
  server.answers['rpc.fn_provider_modes'] = answer
  const run = async (fn: () => PromiseLike<{ error: unknown }>) => !(await fn()).error
  const m = { d: { relationship: { id: 'rel1' } }, run, busy: false, supabase: server.db } as unknown as PartnerModel
  return partOf(PartnerModes, { m })
}
it('sets the modes of transport of a service provider', async () => {
  const page = await modes({ may: true, provider: true, modes: ['OFCL', 'DEXP'], carrier: [] })
  expect(page.at.textContent).toContain('OFCL-FULL CONTAINER LOAD, DEXP-DOMESTIC EXPRESS')
  await press(page.at, 'Edit')
  const box = (name: string) =>
    [...page.at.querySelectorAll('label')].find(l => l.textContent?.includes(name))!.querySelector('input')!
  await act(async () => box('OFCL-').click())
  await act(async () => box('OLCL-').click())
  await press(page.at, 'Save')
  expect(server.last('rpc.fn_provider_modes_save', 'call')).toEqual({ p_rel: 'rel1', p_modes: ['DEXP', 'OLCL'] })
})

it('approves it as a carrier (2PL) apart from that', async () => {
  const page = await modes({ may: true, provider: true, modes: ['OFCL'], carrier: [] })
  expect(page.at.textContent).toContain('Not approved as a carrier')
  const edit = [...page.at.querySelectorAll('button')].filter(b => b.textContent === 'Edit')[1]!
  await act(async () => edit.click())
  const box = [...page.at.querySelectorAll('label')].find(l => l.textContent?.includes('OFCL-'))!
  await act(async () => box.querySelector('input')!.click())
  await press(page.at, 'Save')
  expect(server.last('rpc.fn_carrier_modes_save', 'call')).toEqual({ p_rel: 'rel1', p_modes: ['OFCL'] })
})

it('has no modes of transport for a vendor', async () => {
  expect((await modes({ may: true, provider: false, modes: [], carrier: [] })).at.textContent).toBe('')
})

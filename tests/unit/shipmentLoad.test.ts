// @vitest-environment jsdom
// STEP 3 (docs/adr/0051): shipping requests are loaded on a shipment with its equipment and one service provider.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import LoadCard from '@/features/shipments/components/load/LoadCard'
import LoadForm from '@/features/shipments/components/load/LoadForm'
import NewLoad from '@/features/shipments/components/load/NewLoad'
import {
  acidsOf,
  fits,
  sumOf,
  usedOf,
  written,
  type Load,
  type LoadChoices,
  type OpenRequest,
  type RequestFacts,
  type ShipmentLoad,
} from '@/features/shipments/lib/load'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'
import { chooseVehicle, VEHICLES } from './support/vehicles'

const now = vi.hoisted(() => ({ db: null as unknown, push: vi.fn(), refresh: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: now.push, refresh: now.refresh }),
  usePathname: () => '/shipments',
}))

const facts = (n: number, more: Partial<RequestFacts> = {}): RequestFacts => ({
  ...{ id: `r${n}`, ref: `NIL-SRQ-000${n}`, module: 'FIN', mot: 'OFCL', country: 'CN', party: `Vendor ${n}` },
  ...{ at: '2026-12-27T10:00:00Z', pol: 'CNSHA', pod: 'EGALY', from: null, to: null, kg: 1200, m3: 1.5, lines: 1 },
  orders: [`PO-${n}`],
  ...more,
})
const open = (n: number, more: Partial<OpenRequest> = {}): OpenRequest => ({
  ...{ ...facts(n), missing: null, providers: [{ key: 'O:a', name: 'Forwarder A' }] },
  ...more,
})
const box = (code: string) => ({ code, whole: true })
const choices = (requests: OpenRequest[], more: Partial<LoadChoices> = {}): LoadChoices => ({
  ...{ may: true, requests, loads: [] },
  equipment: { OFCL: [], APAX: [{ code: 'KGM', whole: false }] },
  ...more,
})
const rate = (code: string, qty: number | null) => ({
  ...{ code, basis: 'CONTAINER', rate: 900, currency: 'USD', qty, cost: qty && qty * 900 },
})
const offer = (key: string, more: Partial<Load['offers'][number]> = {}): Load['offers'][number] => ({
  ...{ key, name: `Forwarder ${key}`, carrier: 'Blue Line', days: 21, requests: ['NIL-SRQ-0001'], hidden: false },
  ...{ better: false, sources: [{ way: 'SPOT', no: 'NIL-TND-0001' }], others: 0, total: 90000 },
  rates: [rate('CNDYGP-20ST', 2), rate('CNDYGP-40HC', null)],
  ...more,
})
const load = (more: Partial<Load> = {}): Load => ({
  ...{ id: 'l1', status: 'SENT', sent: '2026-12-27T10:00:00Z', by: 'Sherif', mailed: null, note: 'Soon', reason: null },
  ...{ decided: null, decider: null, provider: null, provider_name: null, requests: [facts(1), facts(2)] },
  ...{ equipment: [{ code: 'CNDYGP-20ST', qty: 2 }], offers: [offer('A', { better: true }), offer('B')] },
  ...{ may: false, decide: false, why: null, shipment: null },
  ...more,
})
let calls: ReturnType<typeof fakeDb>
const db = (answers: Record<string, unknown> = {}) => {
  calls = fakeDb({ 'rpc.fn_vehicles': VEHICLES, ...answers })
  now.db = calls.db
}
const mail = vi.fn()
beforeEach(() => {
  db()
  now.push.mockReset()
  mail.mockReset().mockResolvedValue({ ok: true, json: async () => ({ sent: 1 }) })
  vi.stubGlobal('fetch', mail)
})

it('writes the equipment as it stands behind the number of a shipment', () => {
  const form = { 'CNDYGP-20ST': '2', 'CNDYGP-40HC': '1', 'CNDYGP-40ST': '', 'CNFLFR-40HC': '0' }
  const used = usedOf(form, [box('CNDYGP-20ST'), box('CNDYGP-40ST'), box('CNDYGP-40HC'), box('CNFLFR-40HC')])
  expect(written(used)).toBe('(2/CNDYGP-20ST, 1/CNDYGP-40HC)')
  expect(written([{ code: 'CBM', qty: 1.674 }])).toBe('(1.67/CBM)')
  expect(written([{ code: 'KGM', qty: 48.62 }])).toBe('(48.62/KGM)')
  expect(written([])).toBe('')
})

it('adds up the volume or weight, as long as every request says it', () => {
  expect(sumOf([facts(1), facts(2, { m3: 0.174 })], 'CBM')).toBe('1.674')
  expect(sumOf([facts(1), facts(2)], 'KGM')).toBe('2400')
  expect(sumOf([facts(1), facts(2, { kg: null })], 'KGM')).toBe('')
  expect(sumOf([], 'KGM')).toBe('')
})

it('puts only requests of the same way on one shipment', () => {
  expect(fits(facts(1), [])).toBe(true)
  expect(fits(facts(1), [facts(2)])).toBe(true)
  for (const other of [{ mot: 'OLCL' }, { country: 'IN' }, { pod: 'EGDAM' }, { module: 'FOU' }])
    expect(fits(facts(1, other), [facts(2)])).toBe(false)
})

const boxOf = (page: { at: Element }, name: string) =>
  page.at.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!
const click = (el: HTMLElement) => act(async () => el.click())

it('loads a request with one service provider and opens the shipment', async () => {
  db({
    'rpc.fn_load_submit': load({ status: 'DONE', shipment: { id: 's1', ref: 'NIL-FIN-OFCL-0001', equipment: '' } }),
  })
  const page = await partOf(NewLoad, { choices: choices([open(1), open(2, { missing: 'TENDER' })]), first: 'r1' })
  expect(boxOf(page, 'NIL-SRQ-0001').checked).toBe(true)
  expect(boxOf(page, 'NIL-SRQ-0002').disabled).toBe(true)
  expect(page.text()).toContain('Needs a contract, a tariff or an approved quote')
  expect(page.text()).toContain('One service provider: SUBMIT gives the shipment number.')
  await chooseVehicle(page, 'CNDYGP')
  await page.type('2', 'input[aria-label="QTY CNDYGP-20ST"]')
  expect(page.text()).toContain('(2/CNDYGP-20ST)')
  await page.press('SUBMIT')
  expect(calls.last('rpc.fn_load_submit', 'call')).toEqual({
    p: { requests: ['r1'], equipment: [{ code: 'CNDYGP-20ST', qty: '2' }], note: '' },
  })
  expect(mail).not.toHaveBeenCalled()
  expect(now.push).toHaveBeenCalledWith('/shipments/s1')
})

it('asks the manager when there are several service providers', async () => {
  db({ 'rpc.fn_load_submit': load() })
  const both = [open(1), open(2, { providers: [{ key: 'O:b', name: 'Forwarder B' }] })]
  const page = await partOf(NewLoad, { choices: choices(both), first: 'r1' })
  await click(boxOf(page, 'NIL-SRQ-0002'))
  expect(page.text()).toContain('Forwarder A, Forwarder B')
  expect(page.text()).toContain('More than one service provider')
  await chooseVehicle(page, 'CNDYGP', '40HC')
  await page.press('SUBMIT')
  expect(mail.mock.calls[0][0]).toBe('/api/shipments/load')
  expect(now.push).toHaveBeenCalledWith('/shipments/load/l1')
})

it('says why a shipment cannot be made, and keeps what was filled in', async () => {
  db({ 'rpc.fn_load_submit': { error: { message: 'Choose the equipment and its quantity', code: 'BKORD' } } })
  const page = await partOf(NewLoad, { choices: choices([open(1)]), first: 'r1' })
  await chooseVehicle(page, 'CNDYGP')
  await page.press('SUBMIT')
  expect(page.text()).toContain('Choose the equipment and its quantity')
  expect(boxOf(page, 'QTY CNDYGP-20ST').value).toBe('1')
})

it('is only read by somebody who does not plan shipments, with what waits', async () => {
  const waiting = {
    ...{ id: 'l1', status: 'ASSIGNED' as const, at: '', provider: 'Forwarder A' },
    requests: ['NIL-SRQ-0009'],
  }
  const page = await partOf(NewLoad, { choices: choices([open(1)], { may: false, loads: [waiting] }) })
  expect(page.text()).toContain('Only the Logistics team creates shipments.')
  expect(page.text()).toContain('Service provider assigned: submit it')
  expect(boxOf(page, 'NIL-SRQ-0001').disabled).toBe(true)
})

it('lets the manager compare the service providers and assign one', async () => {
  db({ 'rpc.fn_load_decide': load({ status: 'ASSIGNED', provider: 'B', provider_name: 'Forwarder B', may: true }) })
  const page = await partOf(LoadForm, { load: load({ decide: true }) })
  expect(page.text()).toContain('SERVICE PROVIDERS SIDE BY SIDE')
  const [a, b] = page.at.querySelectorAll<HTMLInputElement>('input[type=radio]')
  expect([a.checked, b.checked]).toEqual([true, false])
  await click(b)
  await page.press('ASSIGN THIS SERVICE PROVIDER')
  expect(calls.last('rpc.fn_load_decide', 'call')).toMatchObject({ p_load: 'l1', p_ok: true, p_provider: 'B' })
  expect(page.text()).toContain('SUBMIT AND GET THE SHIPMENT NUMBER')
})

it('gives the number when the Logistics team submits again', async () => {
  db({
    'rpc.fn_load_step': load({
      status: 'DONE',
      shipment: { id: 's1', ref: 'NIL-FIN-OFCL-0001', equipment: '(2/CNDYGP-20ST)' },
    }),
  })
  const page = await partOf(LoadForm, { load: load({ status: 'ASSIGNED', provider: 'A', may: true }) })
  await page.press('SUBMIT AND GET THE SHIPMENT NUMBER')
  expect(calls.last('rpc.fn_load_step', 'call')).toEqual({ p_load: 'l1', p_action: 'SUBMIT' })
  expect(now.push).toHaveBeenCalledWith('/shipments/s1')
})

it('shows no contract price to somebody who is not a manager', async () => {
  const hidden = offer('A', { hidden: true, rates: [], total: null, others: null })
  const page = await partOf(LoadForm, { load: load({ offers: [hidden], why: 'DIRECTOR' }) })
  expect(page.text()).toContain('Only managers see the prices of a contract.')
  expect(page.text()).toContain('The Logistics Director approves this')
})

const cardOf = async (of: ShipmentLoad | null) => {
  const page = await partOf(LoadCard, { id: 'r1', load: of, way: null })
  await page.unfold()
  return page
}
const asked = (more: Partial<Extract<ShipmentLoad, { request: true }>> = {}): ShipmentLoad => ({
  ...{ request: true, missing: null, may: true, load: null, shipment: null },
  ...more,
})
it('tells on a request where it stands', async () => {
  expect((await cardOf(null)).text()).toBe('')
  expect((await cardOf(asked())).text()).toContain('LOAD ON A SHIPMENT')
  expect((await cardOf(asked({ missing: 'MOVEMENT' }))).text()).toContain('Needs THE MOVEMENT')
  expect((await cardOf(asked({ load: { id: 'l1', status: 'SENT' } }))).text()).toContain('It waits until')
  expect((await cardOf(asked({ load: { id: 'l1', status: 'ASSIGNED' } }))).text()).toContain('is assigned')
  const loaded = asked({ shipment: { id: 's1', ref: 'NIL-FIN-OFCL-0001', equipment: '(2/CNDYGP-20ST)' } })
  expect((await cardOf(loaded)).text()).toContain('NIL-FIN-OFCL-0001(2/CNDYGP-20ST)')
})

it('shows on a shipment the rates offered beside the equipment that was used', async () => {
  const made = { ...{ request: false as const, provider: 'Forwarder A', at: null, by: 'Sherif', hidden: false } }
  const all = { ...made, equipment: [{ code: 'CNDYGP-20ST', qty: 2 }], offer: offer('A'), requests: [facts(1)] }
  const page = await cardOf(all)
  for (const part of ['NIL-SRQ-0001', 'RATES OFFERED AND EQUIPMENT USED', 'CNDYGP-20ST', 'CNDYGP-40HC', 'Not used'])
    expect(page.text()).toContain(part)
  expect((await cardOf({ ...all, hidden: true })).text()).toContain('Only managers see the prices of a contract.')
})

it('the card THE SHIPMENT shows the picture of its mode of transport, a neutral one while there is none', async () => {
  const load = { request: true, missing: null, may: true, load: null, shipment: null } as ShipmentLoad
  const pictureOf = async (way: { mot: string | null; truck: string | null } | null) => {
    const card = await partOf(LoadCard, { id: 'r1', load, way })
    return card.at.querySelector('[data-icon]')?.getAttribute('data-icon')
  }
  expect(await pictureOf({ mot: 'DEXP', truck: null })).toBe('mode-dex')
  expect(await pictureOf({ mot: 'OFCL', truck: 'TRGCDV-AX03' })).toBe('load-fcl')
  expect(await pictureOf({ mot: 'DOMT', truck: 'RTEGJM-DY42' })).toBe('truck-rtegjm')
  expect(await pictureOf({ mot: null, truck: null })).toBe('the-shipment')
  expect(await pictureOf(null)).toBe('the-shipment')
})

it('says whether the shippers of an import can have one ACID', () => {
  const two = (a: Partial<RequestFacts> = {}, b: Partial<RequestFacts> = {}) =>
    acidsOf([facts(1, { mot: 'OCNS', consignee: 'c1', ...a }), facts(2, { mot: 'OCNS', consignee: 'c1', ...a, ...b })])
  expect(two()).toBe('ONE')
  expect(two({ mot: 'OFCL' })).toBe('EACH')
  expect(two({}, { country: 'TR' })).toBe('EACH')
  expect(two({}, { consignee: 'c2' })).toBe('EACH')
  expect(two({ country: null })).toBe('EACH')
  expect(two({}, { party: 'Vendor 1' })).toBeNull()
  expect(two({ module: 'FOU' })).toBeNull()
  expect(two({ pod: 'JOAQJ' })).toBeNull()
  expect(acidsOf([])).toBeNull()
})

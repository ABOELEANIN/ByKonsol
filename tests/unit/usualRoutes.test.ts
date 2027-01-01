// @vitest-environment jsdom
// USUAL ROUTES in the window of a vendor or customer: set beforehand, for each kind of shipment and mode of transport.
import { act, useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import PartnerRoutes from '@/features/partners/components/routes/PartnerRoutes'
import type { PartnerModel } from '@/features/partners/components/usePartner'
import type { UsualRoutes } from '@/features/partners/lib/usualRoutes'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

const site = (id: string, name: string) => ({ id, name, kind: 'WHS', place: 'Izmir, TR' })
const sea = {
  ...{ id: 'r1', module: 'FIN', mot: 'OFCL', origin: 'p1', pol: 'TRIZM', pot: 'GRPIR', pod: 'EGALY' },
  ...{ pof: 'EGCAI', destination: 'o1' },
}
const ROUTES: UsualRoutes = {
  ...{ may: true, kinds: ['FIN', 'LIN', 'FOU'] },
  ...{ own: [site('o1', 'Factory')], party: [{ ...site('p1', 'Mill'), kinds: ['FIN', 'FOU'] }] },
  routes: [sea, { ...sea, id: 'r2', mot: 'APAX', pof: null, origin: null }],
}
let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<object>>>
let asked: { msg: string; run: () => Promise<void> } | null
let saved = true
function Window() {
  const [d, setD] = useState({ relationship: { id: 'rel1' } })
  const run = async (fn: () => PromiseLike<{ error: unknown }>) => {
    const answer = await fn()
    if (!answer.error) setD({ ...d })
    return saved && !answer.error
  }
  const model = { d, run, busy: false, supabase: server.db, setConfirm: (c: typeof asked) => (asked = c) }
  return PartnerRoutes({ m: model as unknown as PartnerModel })
}
const open = async (change: Partial<UsualRoutes> = {}) => {
  server.answers['rpc.fn_party_routes'] = { ...ROUTES, ...change }
  page = await partOf<object>(Window, {})
}
const box = (label: string) => {
  const found = [...page.at.querySelectorAll('select')].find(s => s.getAttribute('aria-label')?.startsWith(label))
  if (!found) throw new Error(`No box "${label}"`)
  return found
}
const fill = (label: string, value: string) =>
  page.type(value, `select[aria-label="${box(label).getAttribute('aria-label')}"]`)
const sent = () => (server.last('rpc.fn_party_route_save', 'call') as { p: Record<string, unknown> })?.p
beforeEach(() => {
  asked = null
  saved = true
  server = fakeDb({
    ...{ 'rpc.fn_party_route_save': 'r3', 'rpc.fn_party_foreign_save': true, 'rpc.fn_unlocode_search': [] },
    'rpc.fn_party_filing_places': [
      { code: 'EGCAI', name: 'Cairo', country: 'EG', country_name: 'Egypt', office_code: '201' },
    ],
  })
  backend.is = server.db
})
afterEach(() => page.leave())

it('shows a route for each mode of transport, and only the Logistics team changes them', async () => {
  await open()
  expect(page.text()).toMatch(/Usual routes · 2.*OFCL-FULL CONTAINER LOADMill → TRIZM → GRPIR → EGALY → Factory/)
  expect(page.text()).toContain('APAX-AIRFREIGHT ON PASSENGER AIRCRAFT')
  expect(page.text()).not.toContain('Incoterm')
  await page.leave()
  await open({ may: false })
  expect(page.button('Edit')).toBeFalsy()
  expect(page.button('+ Add route')).toBeFalsy()
})

it('adds a route: the facilities and the ports follow the kind of shipment', async () => {
  await open()
  await page.press('+ Add route')
  expect((page.button('Save') as HTMLButtonElement).disabled).toBe(true)
  await fill('MODE OF TRANSPORT', 'OLCL')
  await fill('ORIGIN FACILITY', 'p1')
  const filing = 'input[placeholder^="Search by name"]'
  await act(async () => page.at.querySelector<HTMLInputElement>(filing)?.focus())
  await page.type('cai', filing)
  await vi.waitFor(() => expect(page.at.querySelector('[role=option]')?.textContent).toContain('EGCAI'), 4000)
  // at home: no ports, other modes, and only the facilities of the vendor in the own country
  await fill('KIND OF SHIPMENT', 'LIN')
  expect(page.text()).not.toContain('PORT OF')
  expect(box('MODE OF TRANSPORT').value).toBe('')
  expect(box('ORIGIN FACILITY').value).toBe('')
  expect(box('ORIGIN FACILITY').textContent).not.toContain('Mill')
  // to a customer: the goods leave the organization itself
  await fill('KIND OF SHIPMENT', 'FOU')
  expect(box('ORIGIN FACILITY').value).toBe('')
  await fill('ORIGIN FACILITY', 'o1')
  await fill('DESTINATION FACILITY', 'p1')
  await fill('MODE OF TRANSPORT', 'APAX')
  await page.press('Save')
  expect(sent()).toMatchObject({ module: 'FOU', mot: 'APAX', origin: 'o1', destination: 'p1' })
  expect(page.button('Save')).toBeFalsy()
})

it('changes a route, keeps the boxes when it is refused, and asks before it deletes', async () => {
  await open()
  await page.press('Edit')
  expect(box('MODE OF TRANSPORT').value).toBe('OFCL')
  saved = false
  await page.press('Save')
  expect(sent()).toMatchObject(sea)
  expect(page.button('Save')).toBeTruthy()
  await page.press('Cancel')
  await page.press('Delete')
  expect(server.last('rpc.fn_party_route_delete', 'call')).toBeFalsy()
  await act(async () => asked?.run())
  expect(server.last('rpc.fn_party_route_delete', 'call')).toEqual({ p_rel: 'rel1', p_id: 'r1' })
})

it('is not there for an organization that is neither vendor nor customer, and says when it cannot be read', async () => {
  await open({ kinds: [] })
  expect(page.text()).toBe('')
  await page.leave()
  server.answers['rpc.fn_party_routes'] = { error: { message: 'Not allowed' } }
  page = await partOf<object>(Window, {})
  expect(page.at.querySelector('[role=alert]')?.textContent).toBe('Not allowed')
})

it('says whether the organization is foreign or local, and only the Logistics team changes it', async () => {
  await open({ foreign: true, kinds: ['FIN'] })
  expect(page.text()).toMatch(/Foreign organization.*FIN/)
  await page.press('Change to local')
  expect(server.last('rpc.fn_party_foreign_save', 'call')).toEqual({ p_rel: 'rel1', p_foreign: false })
  await page.leave()
  await open({ foreign: false, kinds: ['LIN'], may: false })
  expect(page.text()).toContain('Local organization')
  expect(page.button('Change to foreign')).toBeFalsy()
  await page.leave()
  // no country is known: nothing to say
  await open({ foreign: null })
  expect(page.text()).not.toContain('Foreign or local')
})

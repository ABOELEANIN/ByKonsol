// @vitest-environment jsdom
// MENU LAYOUT with its rows, and the panel beside a close-up on My MAP.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { CloseUpPanel } from '@/features/my-map/components/CloseUpPanel'
import NavMenuEditor from '@/features/navigation/components/NavMenuEditor'
import type { LayoutRow } from '@/features/navigation/components/NavLayout'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/platform/menu' }))

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  localStorage.clear()
})
type Part = Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
type Stored = {
  cid: string
  parent: string | null
  kind: string
  href: string | null
  label: string | null
  hidden: boolean
}
const stored = () => (server.last('rpc.fn_nav_menu_save', 'call') as { p_nodes: Stored[] }).p_nodes
const node = (id: string, more: Partial<LayoutRow>) => ({
  ...{ id, parent_id: null, kind: 'link', href: null, group_key: null, label: null, color: null, hidden: false },
  ...{ sort_order: 0, ...more },
})
// the editor draws every page of the app with the list of all groups: over 4,000 elements, slow in jsdom on a busy machine
vi.setConfig({ testTimeout: 20_000 })
const MENU = [
  node('g1', { kind: 'group', group_key: 'mine', label: 'MINE', color: '#129AF1', sort_order: 0 }),
  node('l1', { parent_id: 'g1', href: '/orders/purchase', sort_order: 0 }),
  node('l2', { parent_id: 'g1', href: '/orders/sales', sort_order: 1 }),
  node('g2', { kind: 'group', group_key: 'other', label: 'OTHER', sort_order: 1 }),
  node('l3', { href: '/platform/menu', sort_order: 2 }),
]
const rowOf = (part: Part, what: string) =>
  [...part.at.querySelectorAll<HTMLElement>('.byk-nav-row')].find(
    r => r.querySelector('input')?.value === what || r.querySelector('.byk-nav-href')?.textContent === what,
  )!
const pressIn = (row: Element, name: string) =>
  act(async () => {
    const named = (b: Element) => b.getAttribute('aria-label') === name || b.textContent?.trim() === name
    ;[...row.querySelectorAll('button')].find(named)!.click()
  })
const typeIn = async (part: Part, row: Element, value: string, what: string) => {
  const box = row.querySelector(what)!
  box.id = 'now'
  await part.type(value, '#now')
  box.id = ''
}
const drag = (el: Element, name: string) =>
  act(async () =>
    el.dispatchEvent(Object.assign(new Event(name, { bubbles: true, cancelable: true }), { dataTransfer: {} })),
  )

it('menu layout: names, colours, order, places and hiding are saved together', async () => {
  server.answers['rpc.fn_nav_menu_get'] = MENU
  const part = await partOf(NavMenuEditor, {})
  await part.unfold()
  expect(part.text()).toContain('Your menu layout is in use.')
  expect(part.button('SAVE FOR EVERYONE')?.disabled).toBe(true)
  expect(rowOf(part, '/platform/menu').textContent).not.toContain('Hide') // there would be no way back to it
  await typeIn(part, rowOf(part, 'MINE'), 'buying', 'input:not([type=color])')
  await typeIn(part, rowOf(part, 'BUYING'), '#00ff00', 'input[type=color]')
  await pressIn(rowOf(part, '/orders/sales'), 'Move up')
  await act(async () =>
    rowOf(part, '/orders/purchase').querySelector<HTMLInputElement>('input[type=checkbox]')!.click(),
  )
  await typeIn(part, rowOf(part, 'OTHER'), 'g1', 'select')
  // a group does not offer itself, or what is inside it, as its place
  const places = [...rowOf(part, 'BUYING').querySelectorAll('option')].map(o => o.textContent)
  expect(places).not.toContain('BUYING')
  expect(places).not.toContain('BUYING › OTHER')
  await part.press('SAVE FOR EVERYONE')
  const mine = stored().filter(n => n.parent === 'g1')
  expect(stored().find(n => n.cid === 'g1')).toMatchObject({ label: 'BUYING', color: '#00FF00' })
  expect(mine.map(n => n.cid)).toEqual(['l2', 'l1', 'g2'])
  expect(mine[1].hidden).toBe(true)
  await part.leave()
})

it('menu layout: rows are dragged into a group, before a link and to the top level, never into themselves', async () => {
  server.answers['rpc.fn_nav_menu_get'] = MENU
  const part = await partOf(NavMenuEditor, {})
  await part.unfold()
  const onto = async (what: string, to: Element) => {
    await drag(rowOf(part, what), 'dragstart')
    await drag(to, 'dragover')
    await drag(to, 'drop')
    await drag(rowOf(part, what), 'dragend')
  }
  await onto('/orders/purchase', rowOf(part, 'OTHER'))
  await onto('OTHER', rowOf(part, '/orders/sales'))
  await onto('MINE', rowOf(part, '/orders/purchase')) // it stands inside MINE by now
  await part.press('SAVE FOR EVERYONE')
  const of = (parent: string | null) => stored().flatMap(n => (n.parent === parent ? [n.cid] : []))
  expect(of('g1')).toEqual(['g2', 'l2'])
  expect(of('g2')).toEqual(['l1'])
  await onto(
    '/orders/purchase',
    [...part.at.querySelectorAll('div')].find(d => d.textContent === 'Drop here to move to the top level')!,
  )
  await part.press('SAVE FOR EVERYONE')
  expect(of(null)).toContain('l1')
  await part.leave()
})

it('menu layout: a group without a name is not saved; a refusal leaves the changes to be saved again', async () => {
  const part = await partOf(NavMenuEditor, {})
  await part.unfold()
  expect(part.text()).toContain('The built-in menu is in use.')
  await part.press('+ NEW GROUP')
  await pressIn(rowOf(part, 'NEW GROUP'), '+ GROUP INSIDE')
  await typeIn(part, rowOf(part, 'NEW GROUP'), ' ', 'input:not([type=color])')
  await part.press('SAVE FOR EVERYONE')
  expect(part.text()).toContain('Every group needs a name')
  expect(server.last('rpc.fn_nav_menu_save', 'call')).toBeUndefined()
  await pressIn(rowOf(part, ' '), 'REMOVE GROUP')
  expect(rowOf(part, 'NEW GROUP')).toBeDefined() // what was inside moves one level up
  server.answers['rpc.fn_nav_menu_save'] = { error: { message: 'Not allowed' } }
  await part.press('SAVE FOR EVERYONE')
  expect(part.text()).toContain('Not allowed')
  expect(part.button('SAVE FOR EVERYONE')?.disabled).toBe(false)
  await part.press('UNDO CHANGES')
  expect(rowOf(part, 'NEW GROUP')).toBeUndefined()
  await part.leave()
})

it('menu layout: the built-in menu comes back for everybody only after a yes', async () => {
  server.answers['rpc.fn_nav_menu_get'] = MENU
  const part = await partOf(NavMenuEditor, {})
  await part.unfold()
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await part.press('BACK TO BUILT-IN MENU')
  expect(ask).toHaveBeenCalledOnce()
  expect(server.calls.some(c => c.on === 'rpc.fn_nav_menu_reset')).toBe(false)
  ask.mockReturnValue(true)
  server.answers['rpc.fn_nav_menu_get'] = []
  await part.press('BACK TO BUILT-IN MENU')
  expect(server.calls.some(c => c.on === 'rpc.fn_nav_menu_reset')).toBe(true)
  expect(part.text()).toContain('The built-in menu is in use.')
  ask.mockRestore()
  await part.leave()
})

type CloseUp = Parameters<typeof CloseUpPanel>[0]
const ship = (reference: string, more: object = {}) => ({
  ...{ id: reference, reference, direction: 'IMPORT', mode: 'SEA', status: 'IN_TRANSIT', goods: `Goods ${reference}` },
  ...{ company: 'Bakery', packages: 10, gross_kg: 1500, cbm: 2.5, containers: ['C1'], value: 100, currency: 'USD' },
  ...{ acid: `9${reference}`, eta: '2026-12-30', etd: '2026-12-01', ...more },
})
const carrier = (kind: string, state: string) => ({
  ...{ key: 'c1', kind, state, name: 'Nile Star', from: 'Izmir', from_code: 'TRIZM', to: null, to_code: 'EGALY' },
  ...{ eta: '2026-12-30', operator: 'Nile Lines', ident: '9321483', progress: 0.5, route: [], trail: [] },
})
const closeUp = (more: object = {}) =>
  ({
    ...{ carrier: null, place: null, ships: [], colors: { A: '#ff0000', B: '#00ff00' }, cargoSel: null },
    ...{ isAdmin: false, now: Date.parse('2026-12-24'), onSel: vi.fn(), onBack: vi.fn(), onMin: vi.fn() },
    ...{ narrow: false, min: false, ...more },
  }) as unknown as CloseUp

it('close-up: the cargo on board is added up, values by currency', async () => {
  const ships = [
    ship('A'),
    ship('B', { currency: 'EUR', containers: null, acid: null, ucr: 'U77', cbm: null }),
    ship('C'),
  ]
  const p = closeUp({ carrier: carrier('VESSEL', 'UNDERWAY'), ships })
  const part = await partOf(CloseUpPanel, p)
  for (const words of [
    'Izmir → EGALY',
    'Under way',
    'Nile Lines',
    '4,500 kg',
    '5 m³',
    '200 USD · 100 EUR',
    'CARGO ON BOARD',
    'UCRD U77',
  ])
    expect(part.text()).toContain(words)
  expect(part.text()).not.toContain('Bakery')
  await act(async () => part.at.querySelector<HTMLElement>('.byk-mm-row')!.click())
  expect(p.onSel).toHaveBeenLastCalledWith('A')
  await part.press('Back to map')
  expect(p.onBack).toHaveBeenCalledTimes(1)
  await part.leave()
})

it('close-up: the chosen shipment opens its card, and all cargo comes back; each carrier has its own words', async () => {
  Element.prototype.scrollIntoView = vi.fn()
  const p = closeUp({ carrier: carrier('TRUCK', 'PORT'), ships: [ship('A')], cargoSel: 'A', isAdmin: true })
  const part = await partOf(CloseUpPanel, p)
  expect(part.text()).toContain('Goods A')
  expect(part.text()).toContain('Customs & documents')
  await part.press('Show all cargo')
  expect(p.onSel).toHaveBeenLastCalledWith(null)
  await act(async () => part.at.querySelector<HTMLElement>('.byk-mm-row')!.click())
  expect(p.onSel).toHaveBeenLastCalledWith(null)
  for (const [kind, state, words] of [
    ['TRUCK', 'PORT', 'Parked'],
    ['TRUCK', 'UNDERWAY', 'On the road'],
    ['FLIGHT', 'UNDERWAY', 'Airborne'],
    ['FLIGHT', 'PORT', 'On the ground'],
    ['VESSEL', 'PORT', 'In port'],
  ]) {
    await part.show({ ...p, carrier: carrier(kind, state) as unknown as CloseUp['carrier'] })
    expect(part.text()).toContain(words)
  }
  await part.show(closeUp({ place: { name: 'Alexandria', kind: 'PORT' }, narrow: true }))
  expect(part.text()).toContain('CARGO AT THIS PLACE')
  expect(part.text()).toContain('No cargo of yours here right now.')
  await part.leave()
})

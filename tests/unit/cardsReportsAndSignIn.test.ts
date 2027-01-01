// @vitest-environment jsdom
// The sign-in form, a forgotten password, the map legend and list, reports, price and stock lists, the card of an
// organization, who is Logistics Manager, invoice lines of a declaration, and the fields of a form.
import { act, createElement, type FunctionComponent } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: {} as object, me: { canBuildProcesses: true } as object | null }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.db }))
vi.mock('@/infra/session/me', () => ({ getMe: async () => now.me }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  redirect: (to: string) => {
    throw new Error(`goes to ${to}`)
  },
}))
import ProcessMapPage from '@/app/(dashboard)/admin/process-map/page'
import TenantsPage from '@/app/(dashboard)/tenants/page'
import { LoginForm, SignedIn } from '@/components/login/LoginForm'
import { LoginOthers } from '@/components/login/LoginOthers'
import ResetPasswordDrawer from '@/features/company/components/ResetPasswordDrawer'
import { LinkedInvoiceLines } from '@/features/customs/components/declaration/LinkedInvoiceLines'
import LmLdClient from '@/features/director/components/LmLdClient'
import { MiniMap, ViewTools } from '@/features/flows/components/canvas/ViewTools'
import { PriceList, StockList } from '@/features/items/components/setup/details/PricesAndStock'
import { StylePacks, VariantLinks } from '@/features/items/components/setup/variants/StylePacks'
import { AccessFields } from '@/features/master-data/components/designer/AccessFields'
import { GoogleNote, MicrosoftNote } from '@/features/messaging/components/emailSetup/SignInNote'
import { Legend, LegendButton } from '@/features/my-map/components/overlays/Legend'
import { ShipListPanel, ShowList } from '@/features/my-map/components/stage/ShipListPanel'
import { PartnerCard } from '@/features/partners/components/PartnerCard'
import { Forwarders, Overdue, Steps, Tools } from '@/features/reports/components/ReportTables'
import { HistoryLog } from '@/features/shipments/components/run/HistoryLog'
import ForgotClient from '@/features/signup/components/ForgotClient'
import { displayValue, FieldInput } from '@/features/work/components/FieldInput'

const NO = { error: { message: 'Not allowed' } }
let server: ReturnType<typeof fakeDb>
let page: { leave: () => Promise<unknown> } | null
const start = (answers: Record<string, unknown> = {}) => {
  server = fakeDb(answers)
  now.db = server.db
}
/** A part drawn with only the values that it reads; the one before it is taken away. */
const draw = async (Part: unknown, props: object = {}) => {
  await page?.leave()
  const p = await partOf(Part as FunctionComponent<object>, props)
  page = p
  await p.unfold()
  return p
}
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click())
const send = (at: Element) =>
  act(
    async () => void at.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  )
beforeEach(() => {
  page = null
  now.me = { canBuildProcesses: true }
  start()
})
afterEach(async () => {
  await page?.leave()
  page = null
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('signing in', () => {
  const words = { userLabel: 'User', userPlaceholder: 'name', passLabel: 'Password', signIn: 'SIGN IN' }
  it('the form says what is wrong, and that it is busy', async () => {
    const m = {
      email: '',
      password: '',
      setEmail: vi.fn(),
      setPassword: vi.fn(),
      signIn: vi.fn(e => e.preventDefault()),
    }
    const p = await draw(LoginForm, { m: { ...m, error: 'Wrong password', loading: false }, c: words })
    expect(p.at.querySelector('[role=alert]')?.textContent).toBe('Wrong password')
    await p.type('mona', '#login-name')
    await p.type('Secret', '#login-password')
    expect([m.setEmail.mock.calls, m.setPassword.mock.calls]).toEqual([[['mona']], [['Secret']]])
    await send(p.at)
    expect(m.signIn).toHaveBeenCalledOnce()
    await p.show({ m: { ...m, error: '', loading: true }, c: words })
    expect(p.button('AUTHENTICATING...')?.disabled).toBe(true)
    expect(p.at.querySelector('[role=alert]')).toBeNull()
  })

  it('a person who is signed in goes on or uses another account', async () => {
    const m = { goOn: vi.fn(), useAnotherAccount: vi.fn(), switching: false }
    const p = await draw(SignedIn, { m: { ...m, current: { name: 'Mona', login: 'mona.a' } } })
    expect(p.text()).toContain('(mona.a)')
    await p.press('CONTINUE')
    await p.press('Use another account')
    expect([m.goOn.mock.calls.length, m.useAnotherAccount.mock.calls.length]).toEqual([1, 1])
    await p.show({ m: { ...m, current: { name: 'mona', login: 'mona' }, switching: true } })
    expect(p.text()).not.toContain('(mona)')
    expect(p.button('Signing out…')?.disabled).toBe(true)
    await p.show({ m: { ...m, current: null } })
    expect(p.text()).toBe('')
  })

  it('other ways to sign in: one at a time', async () => {
    const m = {
      ...{ social: vi.fn(), setSsoOpen: vi.fn(), closeSso: vi.fn(), setSsoEmail: vi.fn() },
      ...{
        organizationSso: vi.fn(e => e.preventDefault()),
        ssoOpen: false,
        ssoEmail: '',
        ssoBusy: false,
        socialBusy: '',
      },
    }
    const p = await draw(LoginOthers, { m })
    await p.press('Sign in with Google')
    expect(m.social).toHaveBeenCalledWith('google')
    await p.press('Sign in with organization SSO')
    expect(m.setSsoOpen).toHaveBeenCalledWith(true)
    await p.show({ m: { ...m, socialBusy: 'google' } })
    expect(p.button('Opening Google…')?.style.opacity).toBe('1')
    expect(p.button('Sign in with LinkedIn')?.style.opacity).toBe('0.5')
    expect([...p.at.querySelectorAll('button')].every(b => b.disabled)).toBe(true)

    await p.show({ m: { ...m, ssoOpen: true } })
    await p.type('mona@nile.example', '#login-sso')
    expect(m.setSsoEmail).toHaveBeenCalledWith('mona@nile.example')
    await send(p.at)
    await p.press('Cancel')
    expect([m.organizationSso.mock.calls.length, m.closeSso.mock.calls.length]).toEqual([1, 1])
    await p.show({ m: { ...m, ssoOpen: true, ssoBusy: true } })
    expect(p.button('OPENING…')?.disabled).toBe(true)
  })

  it('a forgotten password: sent, switched off, or refused with the reason', async () => {
    const answers: object[] = [{ ok: false, error: 'Too many tries' }, { ok: false }, { ok: true }]
    const asked = vi.fn(async () => Response.json(answers.shift()))
    vi.stubGlobal('fetch', asked)
    const p = await draw(ForgotClient)
    await p.type(' mona ')
    await send(p.at)
    expect(p.text()).toContain('Too many tries')
    const body = (asked.mock.calls as unknown as [string, RequestInit][])[0][1].body
    expect(JSON.parse(String(body))).toMatchObject({ login: 'mona' })
    await send(p.at)
    expect(p.text()).toContain('Something went wrong')
    await send(p.at)
    expect(p.text()).toContain('a link is on its way')

    vi.stubGlobal('fetch', async () => Response.json({ ok: false, code: 'mail_off' }))
    const off = await draw(ForgotClient)
    await off.type('mona')
    await send(off.at)
    expect(off.text()).toContain('not switched on yet')
  })

  it('a temporary password is given only when both are the same and strong', async () => {
    const [flash, onClose, onDone] = [vi.fn(), vi.fn(), vi.fn()]
    const person = { id: 'u1', full_name: 'Mona', username: 'mona' }
    const p = await draw(ResetPasswordDrawer, { person, flash, onClose, onDone })
    const boxes = () => [...document.querySelectorAll<HTMLInputElement>('input')]
    const type = async (n: number, value: string) => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      await act(async () => {
        set?.call(boxes()[n], value)
        boxes()[n].dispatchEvent(new Event('input', { bubbles: true }))
      })
    }
    const reset = () => click([...document.querySelectorAll('button')].find(b => b.textContent === 'RESET PASSWORD'))
    await type(0, 'aaaaaaaa')
    await type(1, 'aaaaaaab')
    expect(document.body.textContent).toContain('The two passwords do not match.')
    await type(1, 'aaaaaaaa')
    await reset()
    expect(flash).toHaveBeenLastCalledWith(expect.any(String), false)

    const good = ['river', 'stone', 42].join('-')
    await type(0, good)
    await type(1, good)
    vi.stubGlobal('fetch', async () => new Response('broken', { status: 500 }))
    await reset()
    expect(flash).toHaveBeenLastCalledWith('Reset failed', false)
    expect(onClose).not.toHaveBeenCalled()
    const asked = vi.fn(async () => Response.json({ ok: true }))
    vi.stubGlobal('fetch', asked)
    await reset()
    expect(onDone).toHaveBeenCalledWith('u1')
    expect(onClose).toHaveBeenCalledOnce()
    await p.show({ person: null, flash, onClose })
  })
})

describe('the map', () => {
  const m = {
    ...{ narrow: false, listOpen: false, replayOn: false, flows: false, byCompany: false, view: '2D', home: null },
    ...{ liveData: null, compColor: { a: '#123456' }, shipPorts: [], ships: [] },
  }
  it('the legend names what is drawn now', async () => {
    const p = await draw(Legend, { m })
    expect(p.text()).toContain('Delayed')
    expect(p.text()).not.toContain('Import (inbound)')
    await p.show({ m: { ...m, flows: true, replayOn: true, listOpen: true } })
    expect(p.text()).toContain('Import (inbound)')
    expect(p.text()).toContain('Actual track')
    await p.show({ m: { ...m, byCompany: true } })
    expect(p.text()).not.toContain('Delayed')
    await p.show({ m: { ...m, byCompany: true, liveData: { companies: [{ id: 'a', name: 'Nile' }] }, replayOn: true } })
    expect(p.text()).toContain('Nile')
    await p.show({ m: { ...m, narrow: true, view: '3D', home: { ports: [] } } })
    expect(p.text()).toContain('Vessel')
    await p.show({ m: { ...m, ships: [{ id: 's1', load: 'IGRP' }] } })
    expect(p.text()).toContain('IGRP-CONSOLIDATION IN A FULL TRUCK')
  })
  it('a button opens it, on a wide screen beside the list and above the replay', async () => {
    const setLegendOpen = vi.fn()
    const p = await draw(LegendButton, { m: { legendOpen: false, setLegendOpen } })
    await p.press('Legend')
    expect(setLegendOpen.mock.calls[0][0](false)).toBe(true)
    await p.show({ m: { legendOpen: true, setLegendOpen } })
    expect(p.button('Legend')?.getAttribute('aria-pressed')).toBe('true')
    expect(p.button('Legend')?.style.bottom).toBe('24px')
    await p.show({ m: { legendOpen: true, setLegendOpen, listOpen: true, replayOn: true } })
    expect(p.button('Legend')?.style.bottom).toBe('128px')
    await p.show({ m: { legendOpen: true, setLegendOpen, narrow: true, replayOn: true } })
    expect(p.button('Legend')).toBeUndefined()
  })
  it('the list of shipments finds one on the map', async () => {
    const ship = {
      id: 's1',
      reference: 'SH-1',
      direction: 'IMPORT',
      status: 'IN_TRANSIT',
      acid: '123',
      carrier_name: null,
    }
    const codes = {
      origin_code: 'CNSHA',
      dest_code: 'EGALY',
      module: 'FIN',
      equipment: '(2/CNDYGP-20ST)',
      shipper: 'Mill',
      consignee: 'Nile',
    }
    const m = {
      ...{ narrow: true, data: null, listShips: [], total: 0, sel: null, selShips: [], admin: true, nowMs: 0 },
      ...{ resetView: vi.fn(), setListOpen: vi.fn(), focusShip: vi.fn() },
    }
    const p = await draw(ShipListPanel, { m })
    expect(p.text()).toContain('Loading…')
    await p.show({ m: { ...m, data: {} } })
    expect(p.text()).toContain('No shipments match.')
    const ships = [
      { ...ship, ...codes },
      { ...ship, ...codes, id: 's2', acid: null, ucr: '456', carrier_name: 'NILE STAR', module: null, equipment: null },
    ]
    await p.show({ m: { ...m, data: {}, listShips: ships, total: 5, sel: { type: 'ship', id: 's1' } } })
    expect(p.text()).toContain('ACID 123')
    expect(p.text()).toContain('UCRD 456')
    // the flow beside the number; then the equipment, both parties and the route, each on its own line
    expect(p.text()).toMatch(/SH-1FIN.*\(2\/CNDYGP-20ST\).*Shipper: MillConsignee: Nile— · CNSHA → EGALY/)
    expect(p.text()).toContain('SH-1Import')
    expect(p.text()).toContain('NILE STAR · CNSHA → EGALYs2'.slice(0, -2))
    const rows = () => [...p.at.querySelectorAll<HTMLElement>('.byk-mm-row')]
    expect(rows().map(r => !!r.style.background)).toEqual([true, false])
    await click(rows()[1])
    expect(m.focusShip).toHaveBeenCalledWith(ships[1])
    expect(m.setListOpen).toHaveBeenCalledWith(false)
    await p.press('Map')
    await p.press('Show all')
    expect(m.resetView).toHaveBeenCalledOnce()

    m.setListOpen.mockClear()
    await p.show({
      m: { ...m, narrow: false, data: {}, listShips: ships, selShips: [ships[1]], sel: { type: 'place' } },
    })
    expect(rows().map(r => !!r.style.background)).toEqual([false, true])
    await click(rows()[0])
    expect(m.setListOpen).not.toHaveBeenCalled()
    await p.press('Hide list')
    expect(m.setListOpen).toHaveBeenCalledWith(false)
  })
  it('the closed list is opened again', async () => {
    const m = { narrow: true, full: true, view: '3D', listShips: [1, 2], setListOpen: vi.fn() }
    const p = await draw(ShowList, { m })
    await p.press('SHIPMENTS 2')
    expect(m.setListOpen).toHaveBeenCalledWith(true)
    await p.show({ m: { ...m, narrow: false } })
    expect(p.button('SHIPMENTS 2')?.style.top).toBe('10px')
  })
})

describe('reports', () => {
  const [step, late] = [
    {
      module: 'FIN',
      phase: 'P1',
      step: 'Book',
      party: 'lsp',
      sla_hours: 4,
      avg_hours: 6,
      done: 1,
      open: 2,
      skipped: 0,
    },
    { shipment_id: 'abcdefgh-1', reference: null, module: 'FIN', step: 'Book', party: null, hours_late: 9 },
  ]
  it('a step slower than agreed is marked', async () => {
    const more = { ...step, party: null, sla_hours: null, late: 0, overdue_now: 0 }
    const rows = [{ ...step, late: 1, overdue_now: 1 }, more, { ...more, sla_hours: 8, party: 'somebody' }]
    const p = await draw(Steps, { rep: { steps: rows } })
    const cells = [...p.at.querySelectorAll('tbody tr')].map(r => [...r.querySelectorAll('td')].map(d => d.textContent))
    expect(cells.map(c => c[5]?.includes('▲'))).toEqual([true, false, false])
    expect(cells.map(c => c[3])).toEqual([expect.any(String), '—', 'somebody'])
  })
  it('overdue steps lead to their shipment', async () => {
    const rows = [
      { ...late, due_at: '2026-12-01T10:00:00Z' },
      { ...late, reference: 'SH-7', party: 'other', due_at: '2026-12-01T10:00:00Z' },
    ]
    const p = await draw(Overdue, { rep: { overdue: rows } })
    expect(p.text()).toContain('PAST THEIR DUE TIME (2)')
    expect([...p.at.querySelectorAll('tbody a')].map(a => a.textContent)).toEqual(['abcdefgh', 'SH-7'])
    await p.show({ rep: { overdue: rows, overdue_total: 40 } })
    expect(p.text()).toContain('(40)')
    await p.show({ rep: { overdue: [] } })
    expect(p.text()).toContain('NOTHING IS OVERDUE')
  })
  it('providers and tools: no share of nothing', async () => {
    const lsp = { lsp: 'Delta', quotes: 4, shipments: 2, selected: 1, avg_rate: 1200, min_rate: 900, currency: 'USD' }
    const none = { lsp: 'New', quotes: 0, shipments: 0, selected: 0, avg_rate: null, min_rate: null, avg_transit: null }
    const bare = { ...lsp, currency: null, avg_transit: 3 }
    const p = await draw(Forwarders, { rep: { forwarders: [{ ...lsp, avg_transit: 12 }, none, bare] } })
    expect(p.text()).toContain('25%')
    expect(p.text()).toContain('1,200 USD')
    expect(p.at.querySelectorAll('tbody tr')[1].textContent).toMatch(/—.*—.*—/)
    const tool = { tool: 'Sanctions', code: 'SAN', runs: 3, pass: 2, fail: 1, review: 1 }
    const t = await draw(Tools, { rep: { tools: [tool, { ...tool, runs: 0, pass: 0, fail: 0, review: 0 }] } })
    expect([...t.at.querySelectorAll('tbody tr')].map(r => r.lastElementChild?.textContent)).toEqual(['67%', '—'])
  })
})

describe('lists of goods', () => {
  it('prices and stock', async () => {
    const price = {
      id: 1,
      list: 'STD',
      partner_uid: null,
      min_qty: 1,
      price: 10,
      currency: 'EGP',
      per_qty: 100,
      from: 'a',
    }
    const other = { ...price, id: 2, partner_uid: 'p', partner_name: 'Delta', per_qty: 1, to: '2027-01-01' }
    const p = await draw(PriceList, { prices: [price, other] })
    expect(p.text()).toMatch(/All customers.*10 EGP \/ 100.*—.*Delta.*10 EGP.*2027-01-01/)
    expect((await draw(PriceList, { prices: [] })).text()).toContain('NO PRICES')
    const here = { site_code: 'CAI', bin_code: null, lot_no: null, qty_on_hand: 5, last_move_at: null }
    const moved = {
      site_code: 'ALX',
      bin_code: 'B1',
      lot_no: 'L1',
      qty_on_hand: 6,
      last_move_at: '2026-12-01T00:00:00Z',
    }
    const s = await draw(StockList, { stock: [here, moved], unit: 'KG' })
    expect(s.text()).toMatch(/CAI——5.*ALXB1L16.*2026/)
    expect((await draw(StockList, { stock: [], unit: 'KG' })).text()).toContain('NO STOCK')
  })
  it('variants and packs', async () => {
    const v = await draw(VariantLinks, { variants: [{ code: 'SHIRT/S', status: 'ACTIVE' }] })
    expect(v.at.querySelector('a')?.getAttribute('href')).toContain('item=SHIRT%2FS')
    expect((await draw(VariantLinks, { variants: [] })).text()).toContain('NONE YET')
    const onEdit = vi.fn()
    const packs = [
      { code: 'P1', name: 'Mix', units: 6, pack_item: null, lines: [{ code: 'SHIRT-S', qty: 2 }] },
      { code: 'P2' },
    ]
    const p = await draw(StylePacks, { packs, style: 'SHIRT', w: true, canAdd: true, onEdit })
    expect(p.text()).toContain('×2')
    await p.press('+ NEW PACK')
    await click(p.at.querySelector('tbody tr'))
    expect(onEdit.mock.calls.map(c => c[0])).toEqual([
      { parent: 'SHIRT', lines: [] },
      { ...packs[0], parent: 'SHIRT' },
    ])
    const read = await draw(StylePacks, { packs, style: 'SHIRT', w: false, canAdd: true, onEdit })
    expect(read.button('+ NEW PACK')).toBeUndefined()
    await click(read.at.querySelector('tbody tr'))
    expect(onEdit).toHaveBeenCalledTimes(2)
    expect((await draw(StylePacks, { packs: [], style: 'S', w: true, onEdit })).text()).toContain('NO PACKS')
  })
})

describe('the card of an organization', () => {
  const org = { verification: 'verified', is_tenant: true, parent: 'Delta Group' }
  it('only who may changes it', async () => {
    const setCard = vi.fn()
    const card = { name: 'Delta', local: 'دلتا', country: 'EG', type: '' }
    const p = await draw(PartnerCard, { m: { d: { org, can_edit_org: false }, card, setCard } })
    expect(p.text()).toMatch(/Portal Customer.*Verified.*manages its own card.*Delta Group/)
    expect([...p.at.querySelectorAll('input')].every(i => i.disabled)).toBe(true)
    const open = { org: { verification: 'claimed' }, can_edit_org: true }
    await p.show({ m: { d: open, card, setCard } })
    expect(p.text()).toMatch(/Claimed.*seen by every organization/)
    await p.fill('Legal name', 'Delta Mills')
    await p.fill('Local legal name', 'مطاحن')
    await p.fill('Country', 'sa')
    expect(setCard.mock.calls.map(c => c[0])).toEqual([
      { ...card, name: 'Delta Mills' },
      { ...card, local: 'مطاحن' },
      { ...card, country: 'SA' },
    ])
    await p.show({ m: { d: { org: {}, can_edit_org: true }, card, setCard } })
    expect(p.text()).toContain('Unverified')
  })
  it('who may read and write a table', async () => {
    const up = vi.fn()
    const companies = [{ id: 'nile', name: 'Nile' }]
    const p = await draw(AccessFields, { m: { t: { access: null, tenant_id: null }, up }, companies })
    expect(p.text()).toContain('Portal reference: one shared list')
    await p.type('O', 'select')
    expect(Object.values(up.mock.calls[0][0].access)).toContain('O')
    await p.show({ m: { t: { access: up.mock.calls[0][0].access, tenant_id: null }, up }, companies })
    expect(p.text()).toContain('each organization keeps its own rows')
    const last = [...p.at.querySelectorAll('select')].at(-1)
    last?.setAttribute('data-last', '')
    await p.type('nile', '[data-last]')
    expect(up).toHaveBeenLastCalledWith({ tenant_id: 'nile' })
    await p.show({ m: { t: { access: up.mock.calls[0][0].access, tenant_id: 'nile' }, up }, companies })
    await p.type('', '[data-last]')
    expect(up).toHaveBeenLastCalledWith({ tenant_id: null })
  })
  it.each([
    [GoogleNote, 'Google'],
    [MicrosoftNote, 'Microsoft'],
  ])('what happens at the sign-in for a mailbox %#', async (Note, name) => {
    const p = await draw(Note, { ready: false, kind: 'shared' })
    expect(p.text()).toContain(`switch on ${name} sign-in`)
    await p.show({
      ready: true,
      kind: 'shared',
      func: { name: 'Customs' },
      mailbox: { is_active: true, email_address: 'c@n.example' },
    })
    expect(p.text()).toMatch(/for Customs.*Connected now: c@n\.example/)
    await p.show({ ready: true, kind: 'shared', mailbox: { is_active: false, email_address: 'c@n.example' } })
    expect(p.text()).toContain('for this function')
    expect(p.text()).not.toContain('Connected now')
    await p.show({ ready: true, kind: 'personal' })
    expect(p.text()).toContain('you want in MyLogistics')
  })
})

describe('who is Logistics Manager', () => {
  const [mona, omar] = [
    { id: 'u1', full_name: 'Mona', username: 'mona' },
    { id: 'u2', full_name: 'Omar', username: null, is_active: true, portal_role: 'internal_user' },
  ]
  const rows = [
    {
      id: 'nile',
      name: 'Nile',
      managers: [mona],
      director_lm: null,
      directors: [{ ...omar, director: true }],
      i_am_lm: true,
    },
    { id: 'delta', name: 'Delta', managers: null, director_lm: null, directors: null, i_am_lm: false },
  ]
  const at = (answers: object = {}) => start({ 'rpc.fn_lmld_overview': rows, ...answers })
  const calls = () => server.calls.filter(c => c.on.startsWith('rpc.')).map(c => [c.on, c.value])
  it('a director takes the seat, or gives it to a person', async () => {
    at()
    const p = await draw(LmLdClient, { view: 'director' })
    expect(p.text()).toContain('No Logistics Manager')
    expect(p.text()).toContain('YOU ARE ITS LOGISTICS MANAGER')
    await p.press('MAKE ME ITS LOGISTICS MANAGER')
    expect(p.at.querySelector('select')).toBeNull()
    await p.press('CONFIRM')
    expect(calls().map(c => c[1])).toContainEqual({ p_company: 'delta' })
    expect(p.text()).toContain('Logistics Manager set')
    const people = [omar, { ...mona, is_active: false }, { ...mona, is_active: true, portal_role: 'portal_admin' }]
    const ask = calls().length
    await p.press('SET LM')
    expect(calls().length).toBe(ask + 1)
    const on = calls().at(-1)?.[0] as string
    expect(p.text()).toContain('no other active people yet')
    await p.press('CANCEL')
    server.answers[on] = people
    await p.press('CHANGE LM')
    expect([...p.at.querySelectorAll('option')].map(o => o.textContent)).toEqual(['Choose a person', 'Omar'])
    expect(p.button('CONFIRM')?.disabled).toBe(true)
    await p.type('u2', 'select')
    await p.press('CONFIRM')
    expect(calls().map(c => c[1])).toContainEqual({ p_company: 'nile', p_user: 'u2' })

    server.answers[on] = NO
    await p.press('CHANGE LM')
    expect(p.text()).toContain('Not allowed')
  })
  it('the Director delegates the approvals to the Logistics Manager and takes them back', async () => {
    at({ 'rpc.fn_director_delegate': [{ ...rows[0], lm_approves: '2026-12-27T20:00:00Z' }] })
    const p = await draw(LmLdClient, { view: 'director' })
    await p.press('DELEGATE THE APPROVALS TO THE LM')
    expect(server.last('rpc.fn_director_delegate', 'call')).toEqual({ p_company: 'nile', p_on: true })
    expect(p.text()).toContain('Delegated to the Logistics Manager')
    expect(p.text()).toContain('The Logistics Manager approves now')
    server.answers['rpc.fn_director_delegate'] = NO
    await p.press('TAKE THE APPROVALS BACK')
    expect(server.last('rpc.fn_director_delegate', 'call')).toEqual({ p_company: 'nile', p_on: false })
    expect(p.text()).toContain('Not allowed')
    expect(p.button('TAKE THE APPROVALS BACK')).toBeTruthy()
  })
  it('a refusal keeps the choice open; no organizations and an unread list are told apart', async () => {
    at()
    const p = await draw(LmLdClient, { view: 'admin' })
    expect(p.button('MAKE ME ITS LOGISTICS MANAGER')).toBeUndefined()
    await p.press('SET LM')
    const on = calls().at(-1)?.[0] as string
    server.answers[on] = [{ ...omar, username: 'omar' }]
    await p.press('CANCEL')
    await p.press('SET LM')
    await p.type('u2', 'select')
    server.answers['rpc.fn_set_logistics_manager'] = NO
    await p.press('CONFIRM')
    expect(p.text()).toContain('Not allowed')
    expect(p.text()).toContain('Omar (omar)')

    start({ 'rpc.fn_lmld_overview': [] })
    expect((await draw(LmLdClient, { view: 'director' })).text()).toContain('No organizations are linked to you yet')
    start({ 'rpc.fn_lmld_overview': NO })
    expect((await draw(LmLdClient, { view: 'director' })).text()).toMatch(/Not allowed/)
  })
})

describe('invoice lines of a declaration', () => {
  const link = { invoice_line_id: 'l1', invoice_no: 'INV-1', line_no: 1, quantity: 5, value: 50 }
  const free = { id: 'l2', invoice_no: 'INV-2', line_no: 1, quantity: 9, declared_qty: 0, item_code: 'FLOUR' }
  const full = {
    id: 'l3',
    invoice_no: 'INV-3',
    line_no: 1,
    quantity: 9,
    declared_qty: 9,
    uom: 'KG',
    hs_code: '1101',
    description: 'Oil',
  }
  it('says what can be linked', async () => {
    const p = await draw(LinkedInvoiceLines, { line: {}, i: 0, isEcd: true, pick: [], change: vi.fn() })
    expect(p.text()).toMatch(/SALES.*No invoice lines linked yet.*No sales invoices yet/)
    await p.show({ line: {}, i: 0, isEcd: false, pick: [], change: vi.fn() })
    expect(p.text()).toMatch(/PURCHASE.*No purchase invoices yet/)
  })
  it('links, corrects and takes away; a line already declared asks first', async () => {
    let d = { lines: [{ invoice_links: [link] }] }
    const change = vi.fn(to => void (d = to(d)))
    const props = () => ({ line: d.lines[0], i: 0, isEcd: false, pick: [free, full], change })
    const p = await draw(LinkedInvoiceLines, props())
    await p.type('7', 'input')
    expect(d.lines[0].invoice_links[0]).toMatchObject({ quantity: '7' })
    const [, value] = p.at.querySelectorAll('input')
    value.setAttribute('data-value', '')
    await p.type('70', '[data-value]')
    expect(d.lines[0].invoice_links[0]).toMatchObject({ value: '70' })
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    window.confirm = confirm
    change.mockClear()
    await p.type('l3', 'select')
    expect(change).not.toHaveBeenCalled()
    await p.type('l2', 'select')
    expect(confirm).toHaveBeenCalledOnce()
    expect(d.lines[0].invoice_links).toHaveLength(2)
    await p.show(props())
    await p.press('✕')
    expect(d.lines[0].invoice_links.map(k => k.invoice_line_id)).toEqual(['l2'])
  })
})

describe('the fields of a form', () => {
  const f = (field_type: string, options: object | null = null) => ({
    id: 'f',
    field_key: 'k',
    label: 'Field',
    field_type,
    options,
  })
  it.each([
    [undefined, true, 'Yes'],
    [undefined, false, 'No'],
    [f('CURRENCY'), 12, '12.00 USD'],
    [f('CURRENCY', { decimals: 0 }), 12, '12 USD'],
    [f('HYPERLINK'), 'n.example', 'n.example'],
    [f('DATETIME'), '2026-12-01T10:00', /2026/],
    [f('ATTACHMENT'), [{ path: 'a', name: 'bill.pdf', size: 1, type: '' }], /bill\.pdf/],
    [f('TEXT'), ['a', 'b'], 'a,b'],
  ])('a stored value is shown for a person %#', async (field, k, shown) => {
    const data = { k, k__cur: 'USD' }
    const p = await draw(() => createElement('div', null, displayValue(field as never, data, 'k')))
    expect(p.text()).toMatch(shown instanceof RegExp ? shown : new RegExp(`^${shown.replace('.', '\\.')}$`))
  })
  it.each([
    ['LONG_TEXT', null, 'x', 'x'],
    ['NUMBER', { decimals: 2 }, '1.5', '1.5'],
    ['LARGE_NUMBER', null, '-12a-3', '-123'],
    ['CURRENCY', { lockCurrency: true, currency: 'EUR' }, '9', '9'],
    ['DATE', null, '2026-12-01', '2026-12-01'],
    ['DATETIME', null, '2026-12-01T10:00', '2026-12-01T10:00'],
    ['TIME', null, '10:00', '10:00'],
    ['YES_NO', null, 'NO', 'NO'],
    ['HYPERLINK', null, 'https://n.example', 'https://n.example'],
    ['DROPDOWN', ['A', 'B'], 'B', 'B'],
    ['TEXT', null, 'word', 'word'],
    ['FILE_UPLOAD', null, 'ref', 'ref'],
  ])('%s keeps what is typed', async (type, options, typed, kept) => {
    let vals: Record<string, string> = {}
    const props = () => ({
      f: f(type, options),
      fields: [],
      vals,
      setVals: (to: (s: object) => typeof vals) => (vals = to(vals)),
    })
    const p = await draw(FieldInput, props())
    await p.type(typed)
    expect(vals.k).toBe(kept)
    await p.show(props())
    expect(p.at.querySelector<HTMLInputElement>('input,select,textarea')?.value).toBe(kept)
  })
  it('a tick, a number given later, and results', async () => {
    let vals: Record<string, string> = {}
    const setVals = (to: (s: object) => typeof vals) => (vals = to(vals))
    const p = await draw(FieldInput, { f: f('CHECKBOX'), fields: [], vals, setVals })
    await click(p.at.querySelector('input'))
    expect(vals).toEqual({ k: 'YES' })
    await p.show({ f: f('AUTO_NUMBER', { prefix: 'PO-', digits: 3 }), fields: [], vals: {}, setVals })
    expect(p.text()).toContain('PO-00#')
    await p.show({ f: f('AUTO_NUMBER'), fields: [], vals: {}, setVals })
    expect(p.text()).toMatch(/^#/)
    await p.show({ f: f('AUTO_NUMBER'), fields: [], vals: { k: 'PO-7' }, setVals })
    expect(p.text()).toBe('PO-7')
    const sum = (expr: string) => ({
      f: f('CALCULATED', { expr }),
      fields: [f('CALCULATED', { expr })],
      vals: {},
      setVals,
    })
    await p.show(sum('1 + 2'))
    expect(p.text()).toBe('3ƒ')
    await p.show(sum('1 = 1'))
    expect(p.text()).toMatch(/^(Yes|true)/)
    await p.show(sum('1 + $'))
    expect(p.text()).toContain('Formula error')
    await p.show({ f: f('MASTER_DATA'), fields: [], vals: {}, setVals })
    expect(p.text()).toBe('No source table chosen')
  })
})

describe('the workflow in small', () => {
  it('a click goes there, and so does dragging', async () => {
    const m = {
      ...{ accent: '#fff', mmJump: vi.fn(), pan: { x: 0, y: 0 }, zoom: 1, box: { w: 10, h: 10 } },
      mmItems: [
        { x: 0, y: 0, w: 1, h: 1, s: true },
        { x: 5, y: 5, w: 50, h: 50, c: '#000' },
      ],
    }
    const p = await draw(MiniMap, { m, mm: { w: 100, h: 50, x0: 0, y0: 0, s: 1 } })
    const svg = p.at.querySelector('svg') as SVGSVGElement
    svg.setPointerCapture = vi.fn()
    const point = (type: string, buttons: number) =>
      act(async () => void svg.dispatchEvent(new MouseEvent(type, { bubbles: true, buttons })))
    await point('pointerdown', 1)
    await point('pointermove', 1)
    await point('pointermove', 0)
    expect(m.mmJump).toHaveBeenCalledTimes(2)
  })
  it('undo tells how many steps', async () => {
    const m = { undo: vi.fn(), redo: vi.fn(), zoomAt: vi.fn(), fit: vi.fn(), zoom: 1, undoCount: 2, redoCount: 0 }
    const p = await draw(ViewTools, { m })
    const titled = (t: string) => p.at.querySelector<HTMLButtonElement>(`button[title^="${t}"]`)
    expect(titled('Undo')?.title).toContain('2 steps')
    for (const t of ['Undo', 'Zoom out', 'Zoom in', 'Show the whole']) await click(titled(t))
    expect(m.undo).toHaveBeenCalledOnce()
    expect(m.zoomAt.mock.calls.map(c => Math.round(c[0] * 100))).toEqual([85, 115])
    expect(m.fit).toHaveBeenCalledOnce()
    expect(titled('Redo')?.disabled).toBe(true)
    await p.show({ m: { ...m, undoCount: 1, redoCount: 1 } })
    expect(titled('Undo')?.title).toMatch(/1 step$/)
    await p.show({ m: { ...m, undoCount: 0, ro: true, redoCount: 1 } })
    expect([titled('Undo')?.disabled, titled('Redo')?.disabled]).toEqual([true, true])
  })
})

describe('whole pages', () => {
  it('the history of a shipment names who did it', async () => {
    const e = { at: '2026-12-01T10:00:00Z', kind: 'OTHER', node_id: null, detail: null, actor: null }
    const events = [
      { ...e, id: 1 },
      { ...e, id: 2, actor: 'u1', node_id: 'n1', detail: { error: 'No answer', reason: 'late' } },
      { ...e, id: 3, actor: 'gone' },
    ]
    const p = await draw(HistoryLog, { view: { events, people: { u1: 'Mona' }, nodes: [], names: {} } })
    await p.press('SHOW HISTORY LOG (3)')
    expect(p.text()).toMatch(/System.*No answer · late.*Mona.*Someone/)
    await p.press('HIDE HISTORY LOG')
    expect(p.text()).toBe('SHOW HISTORY LOG (3)')
  })
  it('the organizations of the portal', async () => {
    const nile = {
      id: 'nile-123456',
      name: 'Nile',
      slug: 'nile',
      plan: 'PRO',
      is_active: true,
      created_at: '2026-01-02',
    }
    const bare = { id: null, name: 'Delta' }
    start({ 'rpc.fn_companies': [nile, bare] })
    const p = await draw(await page_(TenantsPage))
    expect(p.text()).toMatch(/2 TENANTS.*nile-123.*PRO.*● ACTIVE.*Delta.*—.*STANDARD.*○ INACTIVE.*—/)
    start({ 'rpc.fn_companies': [] })
    expect((await draw(await page_(TenantsPage))).text()).toMatch(/0 TENANTS.*NO TENANTS FOUND/)
    start({ 'rpc.fn_companies': [nile] })
    expect((await draw(await page_(TenantsPage))).text()).toMatch(/1 TENANT(?!S)/)
  })
  it('the processes by module, only for who may build them', async () => {
    const phases = [
      { id: 'p', steps: [{ id: 's' }, { id: 't' }] },
      { id: 'q', steps: null },
    ]
    start({
      templates: [
        { id: 'a', name: 'Import', is_default: true, modules: { code: 'FIN' }, phases },
        { id: 'b', name: 'Odd', is_default: false, modules: null, phases: null },
      ],
    })
    const p = await draw(await page_(ProcessMapPage))
    expect(p.text()).toMatch(
      /1 TEMPLATE(?!S).*0 TEMPLATES.*FINImport2 PHASES · 2 STEPSDEFAULT.*N\/AOdd0 PHASES · 0 STEPS/,
    )
    expect(p.at.querySelector('a[href="/templates/a"]')).not.toBeNull()
    now.me = null
    await expect(page_(ProcessMapPage)).rejects.toThrow('goes to /open?to=%2Fhome')
  })
})

/** A page of the server, as a part to draw. */
async function page_(Page: () => Promise<React.ReactElement>) {
  const drawn = await Page()
  return () => drawn
}

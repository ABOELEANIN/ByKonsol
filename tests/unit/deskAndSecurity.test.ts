// @vitest-environment jsdom
// The director's desk, the settings of two-step sign-in, the list of process templates and the table layouts of a person.
import { AuthRetryableFetchError } from '@supabase/supabase-js'
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import SecurityPage from '@/app/(dashboard)/security/page'
import TemplatesPage from '@/app/(dashboard)/templates/page'
import DirectorClient from '@/features/director/components/DirectorClient'
import { currentFactor } from '@/shared/lib/signInCode'
import { useLayouts } from '@/shared/ui/table/useLayouts'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown, push: vi.fn(), refresh: vi.fn(), me: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => backend.is }))
vi.mock('@/infra/session/me', () => ({ getMe: async () => backend.me }))
vi.mock('@/features/flows/list', () => ({
  NewTemplate: (p: { companies: unknown[]; modules: unknown[] }) => `NEW ${p.companies.length} ${p.modules.length}`,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: backend.push, refresh: backend.refresh }),
  usePathname: () => '/director',
  redirect: (to: string) => {
    throw new Error(`to ${to}`)
  },
}))

const NO = { error: { message: 'Not allowed' } }
let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  backend.push.mockClear()
  localStorage.clear()
})

it("director's desk: every list of the chosen organization, searching, and working in it", async () => {
  server.answers['rpc.fn_director_overview'] = NO
  const part = await partOf(DirectorClient, {})
  expect(part.text()).toContain('Not allowed')
  const org = (id: string, name: string) => ({
    id,
    name,
    managers: 'Mona',
    partners: 3,
    items: 1200,
    i_am_lm: id === 'o1',
  })
  server.answers['rpc.fn_director_overview'] = [org('o1', 'Bakery'), org('o2', 'Mill')]
  await part.press('TRY AGAIN')
  for (const words of ['Bakery', 'Mill', '1,200', 'YOU ARE ITS LOGISTICS MANAGER']) expect(part.text()).toContain(words)
  await part.type('o2', 'select')
  expect(part.at.textContent).not.toContain('YOU ARE ITS LOGISTICS MANAGER')
  server.answers.purchase_orders = [{ id: 'p1', tenant_id: 'o2', order_no: 'PO-7', order_date: '2026-12-01' }]
  await part.press('PURCHASE ORDERS')
  await act(async () => new Promise(done => setTimeout(done, 5)))
  expect(part.text()).toContain('PO-7')
  expect(part.text()).toContain('1 ROWS')
  const asked = server.calls.filter(c => c.on === 'purchase_orders').at(-1)!
  expect(JSON.stringify(asked.filters)).toContain('["o2"]')
  server.answers['rpc.fn_act_as_manager_start'] = NO
  await part.press('WORK ON IT')
  expect(part.text()).toContain('Not allowed')
  expect(backend.push).not.toHaveBeenCalled()
  server.answers['rpc.fn_act_as_manager_start'] = null
  await part.press('WORK ON IT')
  expect(backend.push).toHaveBeenCalledTimes(1)
  for (const [tab, on] of [
    ['EXTERNAL ORGANIZATIONS', 'rpc.fn_partner_list_v2'],
    ['GOODS & SERVICES', 'rpc.fn_items_page_by'],
    ['LOCATIONS & SITES', 'rpc.fn_director_locations'],
    ['SHIPMENTS', 'shipments'],
    ['SALES ORDERS', 'sales_orders'],
  ]) {
    server.answers[on] = NO
    await part.press(tab)
    await act(async () => new Promise(done => setTimeout(done, 5)))
    expect(part.text()).toContain('Not allowed')
    expect(part.text()).not.toContain('Nothing found.') // what could not be read is not empty
  }
  server.answers.sales_orders = []
  await part.type('SO-1', 'input')
  await act(async () => new Promise(done => setTimeout(done, 400)))
  expect(part.text()).toContain('Nothing found.')
  await part.leave()
})

/** The sign-in service; `refuse` names the step that does not work */
const signIn = () => {
  const is = {
    factors: [] as { id: string; status: string; created_at?: string }[],
    refuse: {} as Record<string, unknown>,
  }
  const step = (name: string, data: unknown = {}) =>
    vi.fn(async (_?: unknown) => (is.refuse[name] ? { data: null, error: is.refuse[name] } : { data, error: null }))
  const mfa = {
    listFactors: vi.fn(async () =>
      is.refuse.list
        ? { data: null, error: is.refuse.list }
        : { data: { totp: is.factors, all: is.factors }, error: null },
    ),
    enroll: step('enroll', { id: 'new', totp: { qr_code: 'data:image/png;base64,', secret: 'ABCD' } }),
    unenroll: step('unenroll'),
    challengeAndVerify: step('verify'),
  }
  backend.is = { ...server.db, auth: { mfa } }
  return { is, mfa }
}

it('two-step sign-in: turned on with a code; only a code that was seen is called wrong', async () => {
  const { is, mfa } = signIn()
  is.factors = [{ id: 'half', status: 'unverified' }]
  const part = await partOf(SecurityPage, {})
  expect(part.text()).toContain('Two-step sign-in is off for your account.')
  is.refuse.enroll = { message: 'mfa_enroll_not_enabled' }
  await part.press('TURN ON')
  expect(part.text()).toContain('Something went wrong. Please try again')
  is.refuse = {}
  await part.press('TURN ON')
  expect(mfa.unenroll).toHaveBeenLastCalledWith({ factorId: 'half' })
  expect(part.text()).toContain('ABCD')
  await part.type('123 456')
  is.refuse.verify = new AuthRetryableFetchError('fetch failed', 0)
  await part.press('VERIFY')
  expect(part.text()).toContain('Something went wrong. Please try again')
  expect(part.at.querySelector('input')?.value).toBe('123 456')
  is.refuse.verify = { message: 'Invalid TOTP code entered', status: 422 }
  await part.press('VERIFY')
  expect(part.text()).toContain('That code did not work.')
  expect(part.at.querySelector('input')?.value).toBe('')
  is.refuse = {}
  is.factors = [{ id: 'new', status: 'verified' }]
  await part.type('654321')
  await part.press('VERIFY')
  expect(mfa.challengeAndVerify).toHaveBeenLastCalledWith({ factorId: 'new', code: '654321' })
  expect(part.text()).toContain('Two-step sign-in is now on.')
  expect(backend.refresh).toHaveBeenCalled()
  // turning it off again: a refusal does not stand beside "is now on"
  is.refuse.unenroll = { message: 'AAL2 required to unenroll verified factor' }
  await part.press('TURN OFF')
  await part.press('YES, TURN OFF')
  expect(part.text()).toContain('Something went wrong. Please try again')
  expect(part.text()).not.toContain('AAL2')
  expect(part.text()).not.toContain('is now on')
  is.refuse = {}
  is.factors = []
  await part.press('TURN OFF')
  await part.press('YES, TURN OFF')
  expect(part.text()).toContain('Two-step sign-in is now off.')
  await part.leave()
})

it('two-step sign-in: required for a role it cannot be turned off; not known is not "off"', async () => {
  const { is } = signIn()
  server.answers['rpc.me_role'] = 'super_admin'
  is.refuse.list = { message: 'No connection' }
  const part = await partOf(SecurityPage, {})
  expect(part.text()).not.toContain('is off for your account')
  is.refuse = {}
  await part.press('TRY AGAIN')
  expect(part.text()).toContain('Two-step sign-in is required for your role.')
  await part.press('TURN ON')
  await part.press('CANCEL')
  expect(part.text()).toContain('is off for your account')
  is.factors = [{ id: 'f', status: 'verified' }]
  await part.leave()
  const on = await partOf(SecurityPage, {})
  expect(on.text()).toContain('it cannot be turned off')
  expect(on.button('TURN OFF')).toBeUndefined()
  await on.leave()
})

it('two-step sign-in: set up again; the old codes stop only when the new one is confirmed', async () => {
  const { is, mfa } = signIn()
  server.answers['rpc.me_role'] = 'super_admin'
  const old = { id: 'old', status: 'verified', created_at: '2026-12-21T07:06:00Z' }
  const fresh = { id: 'new', status: 'verified', created_at: '2026-12-28T09:00:00Z' }
  is.factors = [old]
  const part = await partOf(SecurityPage, {})
  await part.press('SET UP AGAIN')
  await part.press('CANCEL')
  expect(mfa.unenroll.mock.calls).toEqual([[{ factorId: 'new' }]])
  await part.press('SET UP AGAIN')
  await part.type('111111')
  is.refuse.verify = { message: 'Invalid TOTP code entered', status: 422 }
  await part.press('VERIFY')
  expect(mfa.unenroll).not.toHaveBeenCalledWith({ factorId: 'old' })
  is.refuse = { unenroll: { message: 'No connection' } }
  is.factors = [old, fresh]
  await part.type('222222')
  await part.press('VERIFY')
  expect(part.text()).toContain('the old ones could not be switched off')
  is.refuse = {}
  mfa.unenroll.mockClear()
  await part.press('SET UP AGAIN')
  await part.type('333333')
  await part.press('VERIFY')
  expect(mfa.unenroll.mock.calls).toEqual([[{ factorId: 'old' }]])
  expect(part.text()).toContain('You can delete the old entry')
  await part.leave()
})

it('two-step sign-in: the code belongs to the newest confirmed entry', () => {
  const of = (id: string, status: string, day: number) => ({ id, status, created_at: `2026-12-0${day}T08:00:00Z` })
  expect(currentFactor([of('a', 'verified', 1), of('b', 'verified', 3), of('c', 'unverified', 5)])?.id).toBe('b')
  expect(currentFactor([of('c', 'unverified', 5)])).toBeUndefined()
})

it('process templates: standard ones first, with their numbers; without the organizations there is no page', async () => {
  backend.me = { canBuildProcesses: true, tenant_id: 'o1', isPlatformAdmin: true }
  const template = (id: string, more: object) => ({
    ...{ id, name: id, description: null, is_default: false, tenant_id: 'o1', module_id: 'm' },
    ...{ flow_version: null, flow_dirty: false, modules: { code: 'FOU', name: 'x' }, phases: null, ...more },
  })
  server.answers.templates = [
    template('Own', { flow_version: 2, flow_dirty: true, phases: [{ id: 1, steps: [{}, {}] }, { id: 2 }] }),
    template('Standard', { is_default: true, flow_version: 1, tenant_id: null, description: 'For all', modules: null }),
    template('New', {}),
  ]
  server.answers.modules = [{ id: 'm', code: 'FOU', name: 'x' }]
  server.answers['rpc.fn_companies'] = [{ id: 'o1', name: 'Bakery', company_type: 'customer' }]
  const page = await TemplatesPage()
  const part = await partOf(() => page, {})
  const cards = [...part.at.querySelectorAll('a')].map(a => a.textContent)
  expect(cards[0]).toBe('N/ADEFAULTStandardWORKFLOW v1 · LIVEFor all0 PHASES0 STEPS')
  expect(cards[1]).toBe('FOUNewBAKERYWORKFLOW NOT PUBLISHED0 PHASES0 STEPS')
  expect(cards[2]).toBe('FOUOwnBAKERYWORKFLOW v2 · UNPUBLISHED CHANGES2 PHASES2 STEPS')
  expect(part.text()).toContain('NEW 1 1')
  await part.leave()
  server.answers['rpc.fn_companies'] = NO
  await expect(TemplatesPage()).rejects.toThrow('Not allowed')
  backend.me = { canBuildProcesses: false }
  await expect(TemplatesPage()).rejects.toThrow('to /open?to=%2Fhome')
})

it('table layouts: a change is kept in this browser until the account has it', async () => {
  vi.useFakeTimers()
  server = fakeDb({}, { id: 'me' })
  backend.is = server.db
  const kept = { owner: 'me', own: { t: { widths: { a: 1 } } }, unsaved: {} }
  localStorage.setItem('byk.tables.v2', JSON.stringify(kept))
  const tables = server.calls
  const on = await screenOf(() => useLayouts())
  const of = tables.find(c => c.on !== 'auth')!.on
  server.answers[`${of}.upsert`] = NO
  await on.does(m => m.update('t', p => ({ ...p, hidden: ['b'] })))
  await act(async () => vi.advanceTimersByTimeAsync(700))
  expect(on.now.is.note).toBe('Not allowed')
  const inBrowser = () => JSON.parse(localStorage.getItem('byk.tables.v2')!)
  expect(Object.keys(inBrowser().unsaved)).toEqual(['t'])
  await on.leave()
  server.answers[`${of}.upsert`] = null
  const again = await screenOf(() => useLayouts()) // the next visit brings it to the account
  await act(async () => vi.advanceTimersByTimeAsync(10))
  expect(inBrowser().unsaved).toEqual({})
  expect(again.now.is.prefs.t).toMatchObject({ hidden: ['b'] })
  await again.does(m => m.setDefault('t', { hidden: ['c'] } as never))
  expect(again.now.is.defaults.t).toEqual({ hidden: ['c'] })
  await again.does(m => m.resetOne('t'))
  expect(again.now.is.prefs.t).toEqual({ hidden: ['c'] })
  await again.does(m => m.setDefault('t', null))
  expect(again.now.is.note).toBe('Default cleared')
  server.answers['rpc.fn_layouts_reset_all'] = 4
  await again.does(m => m.resetEveryone())
  expect(again.now.is.note).toContain('4 saved layout(s) removed')
  await again.leave()
  vi.useRealTimers()
})

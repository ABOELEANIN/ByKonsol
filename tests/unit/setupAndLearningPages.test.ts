// @vitest-environment jsdom
// Categories and routings, contracts, the B/L check, signing up, what the AI learns, and the first loading of the cache.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { InternalBanner, InternalUserList } from '@/features/access/components/InternalAs'
import type { ActAsState } from '@/features/access/components/actAsShared'
import { ContractsClient } from '@/features/contracts/components/ContractsClient'
import type { Contract } from '@/features/contracts/lib/contract'
import { CategoriesTab } from '@/features/items/components/setup/CategoriesTab'
import { RoutingsTab } from '@/features/items/components/setup/RoutingsTab'
import type { P } from '@/features/items/components/setup/shared'
import LearningClient from '@/features/platform/components/learning/LearningClient'
import type { AiPlan, Dash } from '@/features/platform/lib/aiManager'
import BLCheckForm from '@/features/shipments/components/BLCheckForm'
import SignupClient from '@/features/signup/components/SignupClient'
import { useTableUnderPointer } from '@/shared/ui/table/useTableUnderPointer'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: {} as object, path: '/home' }))
const router = vi.hoisted(() => ({ refresh: vi.fn() }))
const cache = vi.hoisted(() => ({
  ...{ sync: vi.fn(), clearCache: vi.fn(), warmWorld: vi.fn() },
  tell: (_: { busy: boolean; done: number; total: number; first: boolean }) => {},
}))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => backend.path }))
vi.mock('@/infra/cache/bcache', () => ({
  ...{ sync: cache.sync, clearCache: cache.clearCache },
  onProgress: (to: typeof cache.tell) => {
    cache.tell = to
    return () => {}
  },
}))
vi.mock('@/infra/cache/mapcache', () => ({ warmWorld: cache.warmWorld }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
const flash = vi.fn()
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  backend.path = '/home'
  vi.clearAllMocks()
  window.matchMedia = vi.fn(() => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as never
})
afterEach(async () => {
  await page?.leave()
  vi.unstubAllGlobals()
})
const sent = (fn: string) => server.last(`rpc.${fn}`, 'call')
const named = (label: string, value: string) => page.type(value, `[aria-label="${label}"]`)
const rest = (ms: number) => act(() => new Promise(done => setTimeout(done, ms)))
const row = (says: string) =>
  act(async () => [...page.at.querySelectorAll('tr')].find(r => r.textContent?.includes(says))?.click())

describe('goods and services setup', () => {
  const reloadMeta = vi.fn()
  const setup = async (tab: typeof CategoriesTab, meta: object) => {
    page = await partOf(tab, { meta, supabase: server.db, tenant: 't1', flash, reloadMeta } as unknown as P)
    await page.unfold()
  }

  it('categories stand as a tree; one that is refused stays open', async () => {
    const categories = [
      { code: 'SHIRTS', name: 'Shirts', parent: 'WEAR', items: 3, active: false },
      { code: 'WEAR', name: 'Wear', parent: null, items: 0, active: true, sort: 2 },
    ]
    await setup(CategoriesTab, { can_write: true, categories })
    expect([...page.at.querySelectorAll('tbody tr')].map(r => r.textContent)).toEqual([
      'WEARWear0Yes',
      '└ SHIRTSShirts3No',
    ])
    await row('SHIRTS')
    await page.fill('INSIDE CATEGORY', '')
    await page.fill('NAME', 'All shirts')
    await page.press('ACTIVE')
    server.answers['rpc.fn_itemx_category_save'] = NO
    await page.press('SAVE')
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    delete server.answers['rpc.fn_itemx_category_save']
    await page.press('SAVE')
    expect(sent('fn_itemx_category_save')).toMatchObject({
      ...{ p_tenant: 't1', p_is_new: false },
      p_cat: { code: 'SHIRTS', parent: '', name: 'All shirts', active: true },
    })
    expect(reloadMeta).toHaveBeenCalledTimes(1)
    await row('WEAR')
    await page.press('REMOVE')
    expect(sent('fn_itemx_category_remove')).toEqual({ p_tenant: 't1', p_code: 'WEAR' })
    await page.press('+ NEW CATEGORY')
    expect(page.button('SAVE')?.disabled).toBe(true)
    await page.fill('CATEGORY CODE', 'new shoes!')
    await page.fill('NAME', 'Shoes')
    await page.fill('SORT ORDER', '4')
    await page.press('SAVE')
    expect(sent('fn_itemx_category_save')).toMatchObject({ p_is_new: true, p_cat: { code: 'NEWSHOES', sort: '4' } })
  })

  it('a reader sees a category but cannot change it', async () => {
    await setup(CategoriesTab, { categories: [{ code: 'WEAR', name: 'Wear' }] })
    expect(page.button('+ NEW CATEGORY')).toBeUndefined()
    await row('WEAR')
    expect([page.button('SAVE'), page.button('REMOVE')]).toEqual([undefined, undefined])
    await page.press('CLOSE')
    await page.leave()
    await setup(CategoriesTab, {})
    expect(page.text()).toContain('NO CATEGORIES YET')
  })

  it('a routing keeps its steps; a cost brings its currency', async () => {
    const steps = [
      { step_no: 10, operation: 'Cut', run_minutes: 1.5 },
      { step_no: 20, run_minutes: 2 },
    ]
    await setup(RoutingsTab, { can_write: true, routings: [{ code: 'SEW', name: 'Sewing', steps, active: true }] })
    expect(page.text()).toContain('SEWSewing23.5Yes')
    await row('SEW')
    await page.press('+ ADD STEP')
    await page.press('REMOVE') // the first one of the page is the first step's
    await page.type('Stitch', `[role=dialog] tbody tr:nth-child(1) td:nth-child(2) input`)
    await page.type('Hall 2', `[role=dialog] tbody tr:nth-child(1) td:nth-child(3) input`)
    await page.type('50', `[role=dialog] tbody tr:nth-child(1) td:nth-child(6) input`)
    await page.press('SAVE')
    expect(sent('fn_itemx_routing_save')).toMatchObject({
      p_is_new: false,
      p_r: {
        code: 'SEW',
        steps: [
          { step_no: '20', operation: 'Stitch', work_center: 'Hall 2', cost_per_hour: '50', currency: 'EGP' },
          { step_no: '30', run_minutes: '0' },
        ],
      },
    })
    await page.press('+ NEW ROUTING')
    await page.fill('ROUTING CODE', 'dye')
    await page.fill('NAME', 'Dyeing')
    await page.press('SAVE')
    expect(sent('fn_itemx_routing_save')).toMatchObject({ p_is_new: true, p_r: { code: 'DYE', steps: [] } })
  })
})

describe('contracts and tariffs', () => {
  const contract: Contract = {
    ...{ id: 'k1', tenant_id: 't1', party_kind: 'VOCC', party_name: 'Sea Line', contract_no: null, currency: 'USD' },
    ...{ valid_from: '2025-01-01', valid_to: '2025-12-31', doc_path: 'p/a.pdf', doc_name: 'a.pdf', note: null },
    may_change: true,
    lines: [
      { svc: 'DDEM', port: null, size: null, basis: 'CONTAINER', free: 7, steps: [{ from: 8, price: 20 }] },
      { svc: 'DSTG', port: 'EGALY', size: '40', basis: 'SHIPMENT', free: 3, steps: [] },
    ],
  }
  const open = async (list: unknown = [contract], tariffs = false) => {
    server.answers['rpc.fn_contracts'] = list
    page = await partOf(ContractsClient, { tenantId: 't1', isAdmin: true, tariffs })
    await page.unfold()
  }

  it('says why the list cannot be read, and when there is none', async () => {
    await open(NO)
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_contracts'] = []
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('No contracts yet.')
  })

  it('a price that is half filled in is told, a refusal keeps the window', async () => {
    await open([], true)
    await page.press('+ NEW TARIFF')
    await page.press('Published tariff')
    await page.press('SAVE')
    expect(page.text()).toContain('Enter whose tariff it is')
    await page.fill('TARIFF OF', 'Port')
    await page.press('SAVE')
    expect(page.text()).toContain('Enter the first day of the tariff')
    await page.fill('KIND', 'PORT')
    await page.fill('FIRST DAY', '2027-01-01')
    await page.fill('FREE DAYS', '5')
    await page.fill('SERVICE', 'DSTG')
    await page.fill('CONTAINER SIZE', '40')
    await named('From day', '6')
    await page.press('SAVE')
    expect(page.text()).toContain('Enter both the day and the price')
    await named('Price per day', '12')
    await page.press('+ ADD PRICE')
    await page.press('+ ADD LINE')
    server.answers['rpc.fn_contract_save'] = NO
    await page.press('SAVE')
    expect(page.text()).toContain('Not allowed')
    delete server.answers['rpc.fn_contract_save']
    await page.press('SAVE')
    expect(sent('fn_contract_save')).toMatchObject({
      p_id: null,
      p_data: {
        ...{ published: true, is_tariff: true, party_name: 'Port', party_kind: 'PORT' },
        // the line that was added and left empty is not sent
        lines: [{ svc: 'DSTG', size: '40', free: '5', steps: [{ from: '6', price: '12' }] }],
      },
    })
    expect(page.at.querySelector('[role=dialog]')).toBeNull()
  })

  it('shows a contract in words, opens its document, and deletes it after a second press', async () => {
    const opened = vi.fn()
    vi.stubGlobal('open', opened)
    await open([contract])
    for (const said of ['Expired', 'Every port', 'EGALY', 'From day 8: 20 USD']) expect(page.text()).toContain(said)
    server.answers['storage.createSignedUrl'] = NO
    await page.press('a.pdf')
    expect([page.text().includes('Not allowed'), opened.mock.calls.length]).toEqual([true, 0])
    server.answers['storage.createSignedUrl'] = { signedUrl: 'https://files/a' }
    await page.press('a.pdf')
    expect(opened).toHaveBeenCalledWith('https://files/a', '_blank', 'noopener')
    await page.press('EDIT')
    await page.press('REMOVE LINE')
    await page.press('DELETE')
    expect(sent('fn_contract_delete')).toBeUndefined()
    await page.press('REALLY DELETE?')
    expect(sent('fn_contract_delete')).toEqual({ p_id: 'k1' })
  })

  it('every row is on one of the two pages: a published one is a tariff, also without the mark', async () => {
    const list = [
      contract,
      { ...contract, id: 'k2', party_name: 'Port Authority', is_tariff: true },
      { ...contract, id: 'k3', party_name: 'Every Line', tenant_id: null, is_tariff: false, may_change: false },
    ]
    const names = () => ['Sea Line', 'Port Authority', 'Every Line'].filter(n => page.text().includes(n))
    await open(list)
    expect(names()).toEqual(['Sea Line'])
    expect(page.text()).toContain('SERVICE LEVELS')
    await page.leave()
    await open(list, true)
    expect(names()).toEqual(['Port Authority', 'Every Line'])
    expect(page.text()).toContain('Published tariff')
    expect(page.text()).not.toContain('SERVICE LEVELS')
    // entered on the wrong page: it moves to the other one
    await page.press('EDIT')
    await page.press('This is a tariff, not a contract')
    await page.press('SAVE')
    expect(sent('fn_contract_save')).toMatchObject({ p_id: 'k2', p_data: { is_tariff: false } })
  })

  it('a document is named in the contract only when it arrived', async () => {
    await open()
    const send = () =>
      act(async () => {
        const box = page.at.querySelector<HTMLInputElement>('input[type=file]') as HTMLInputElement
        Object.defineProperty(box, 'files', { value: [new File(['x'], 'new one.pdf')], configurable: true })
        box.dispatchEvent(new Event('change', { bubbles: true }))
      })
    server.answers['storage.upload'] = NO
    await send()
    expect([page.text().includes('Not allowed'), sent('fn_contract_document')]).toEqual([true, undefined])
    delete server.answers['storage.upload']
    // a form that is open meanwhile stays open
    await page.press('+ NEW CONTRACT')
    await send()
    expect(page.text()).toContain('NEW CONTRACT')
    expect(page.button('SAVE')).toBeDefined()
    expect(sent('fn_contract_document')).toMatchObject({ p_id: 'k1', p_name: 'new one.pdf' })
    expect((sent('fn_contract_document') as { p_path: string }).p_path).toMatch(/^t1\/contracts\/k1\/\d+_new_one\.pdf$/)
  })
})

it('a B/L check that was saved once is changed, not added again', async () => {
  page = await partOf(BLCheckForm, { shipmentId: 's1', tenantId: 't1', existing: null })
  await page.press('Shipper name matches contract')
  await page.type('Name misspelled', 'textarea')
  expect(page.text()).toContain('1/21 CHECKS PASSED')
  server.answers['bl_checks.insert'] = []
  await page.press('SAVE B/L CHECK')
  expect([page.text().includes('Not saved'), router.refresh.mock.calls.length]).toEqual([true, 0])
  server.answers['bl_checks.insert'] = [{ id: 'b1' }]
  server.answers['bl_checks.update'] = [{ id: 'b1' }]
  await page.press('SAVE B/L CHECK')
  expect(server.last('bl_checks', 'insert')).toMatchObject({ shipment_id: 's1', discrepancy_notes: 'Name misspelled' })
  await page.press('✓Shipper name matches contract')
  await page.press('SAVE B/L CHECK')
  expect(server.last('bl_checks', 'update')).toMatchObject({ checks: { shipper_name: false } })
  expect(server.calls.filter(c => c.verb === 'insert')).toHaveLength(2)
  expect(router.refresh).toHaveBeenCalledTimes(2)
})

describe('acting as an internal user', () => {
  const person = { user_id: 'u1', full_name: 'Mona', username: 'mona', portal_role: 'user', organization_id: 'o1' }

  it('lists the people with their departments; a refusal is told', async () => {
    server.answers['rpc.fn_act_as_internal_users'] = [
      { ...person, organization_name: 'Mill', departments: 'Customs, Finance' },
      { ...person, user_id: 'u2', organization_id: 'o2', organization_name: 'Port', portal_role: 'stakeholder_admin' },
    ]
    server.answers['rpc.fn_act_as_internal_start'] = NO
    page = await partOf(InternalUserList, { q: 'mo', currentId: 'u2' })
    await rest(270)
    expect(page.text()).toContain('Customs, Finance · Mill')
    expect(page.text()).toContain('CURRENT')
    await page.press('ACT AS')
    expect(sent('fn_act_as_internal_start')).toEqual({ p_user: 'u1' })
    expect(page.text()).toContain('Not allowed')
  })

  it('an unread list is not called empty', async () => {
    server.answers['rpc.fn_act_as_internal_users'] = NO
    page = await partOf(InternalUserList, { q: '' })
    await rest(270)
    expect(page.text()).not.toContain('No internal users found.')
    server.answers['rpc.fn_act_as_internal_users'] = []
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('No internal users found.')
  })

  it('the bar says as whom, and why it cannot be stopped', async () => {
    server.answers['rpc.fn_act_as_internal_stop'] = NO
    const st = { internal_user_name: 'Mona', internal_company_name: 'Mill', manager_customer_id: 'c1' } as ActAsState
    const onSwitch = vi.fn()
    page = await partOf(InternalBanner, { st, onSwitch })
    await page.press('SWITCH USER')
    await page.press('STOP · BACK TO LOGISTICS MANAGER')
    expect(page.text()).toContain('Not allowed')
    expect(onSwitch).toHaveBeenCalled()
  })
})

describe('signing up', () => {
  const answer = (body: object, ok = true) => {
    const asked = vi.fn(async (_url: string, _init: RequestInit) => ({ ok, json: async () => body }))
    vi.stubGlobal('fetch', asked)
    return asked
  }
  const send = async (email: string) => {
    await page.type(email, 'input[type=email]')
    await act(
      async () =>
        void page.at.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
    )
  }

  it('sends a link to a work address, and lets the person use another one', async () => {
    const asked = answer({ ok: true })
    page = await partOf(SignupClient, {})
    await send('me@portal.bykonsol.com')
    expect([page.text().includes('Enter your work email'), asked.mock.calls.length]).toEqual([true, 0])
    await send(' me@mill.com ')
    expect(JSON.parse(String(asked.mock.calls[0][1].body))).toMatchObject({ email: 'me@mill.com', company_fax: '' })
    expect(page.text()).toContain('Check your email')
    await page.press('Use another email')
    expect(page.text()).toContain('Register your organization')
  })

  it('says why no link was sent', async () => {
    answer({ ok: false, code: 'mail_off' }, false)
    page = await partOf(SignupClient, {})
    await send('me@mill.com')
    expect(page.text()).toContain('Registration by email is not switched on yet.')
    answer({ ok: false }, false)
    await send('me@mill.com')
    expect(page.text()).toContain('Something went wrong. Please try again')
  })

  it('goes on with Google or LinkedIn, or says that it is not switched on', async () => {
    const signInWithOAuth = vi.fn(async (_: { provider: string; options: object }) => ({
      error: { message: 'Provider is not enabled' },
    }))
    backend.is = { ...server.db, auth: { signInWithOAuth } }
    page = await partOf(SignupClient, {})
    await page.press('Continue with Google')
    expect(signInWithOAuth.mock.calls[0][0].options).toMatchObject({ queryParams: { prompt: 'select_account' } })
    expect(page.text()).toContain('That sign-in option is not switched on yet.')
    signInWithOAuth.mockResolvedValue({ error: { message: 'Too many tries' } })
    await page.press('Continue with LinkedIn')
    expect(page.text()).toContain('Too many tries')
  })
})

describe('what the AI learns', () => {
  const law = {
    ...{ id: 'g1', title: 'Decree 5', authority: 'Customs', reference: '5/2026', issued_on: null, effective_on: null },
    ...{ summary: 'New form', module_codes: [], organization_ids: ['c1'], rule_tags: ['ACI'], open_flags: 1 },
    ...{ total_flags: 2, created_at: '2026-12-01T00:00:00Z' },
  }
  const DASH: Dash = {
    health: {
      ...{ captured_today: 1, captured_week: 2, captured_total: 3, facts_total: 4, processed_ok: 5, failed: 1 },
      ...{ queue_depth: 600, oldest_waiting: '2026-12-01T00:00:00Z', email: { done: 3, error: 1, waiting: 2 } },
      ...{ ai_key_saved: false, learn_personal_email: false },
      recent_errors: [{ event: 'EMAIL', error: 'No answer', at: '2026-12-01T00:00:00Z' }],
    },
    companies: [3, 12, 40].map((closed, i) => ({
      ...{ id: `c${i}`, name: `Org ${i}`, closed, shipments_seen: 1, facts: 1, benchmarks: 0, stakeholders: 0 },
      last_learned: null,
    })),
    quality: [
      {
        ...{ company: 'Org 1', scope: 'FIN', label: 'Clearance', n: 12, mean_hours: 30, p90_hours: null },
        ...{ state: 'volatile', anomaly: true },
      },
    ],
    platform: { phase: 'Off', min_sample: 5 },
    legal: [law],
    customer_companies: [{ id: 'c1', name: 'Org One' }],
    modules: ['FIN', 'FOU'],
  }
  const PLAN: AiPlan = {
    ...{ silent_until: '2028-12-01T00:00:00Z', silent: true, days_left: 700, retention_days: 730, email_cap: 50 },
    ...{ all_shared_email: false, ai_key_saved: false, sources: ['orders'], platform_benchmarks: 2, platform_ready: 1 },
    growth: [{ month: '2026-12', raw_events: 7, facts: 6, benchmarks: 5, emails_read: 4, companies: 3 }],
    domains: { timing: 2 },
  }
  const learning = async () => {
    server.answers['rpc.fn_learn_dashboard'] ??= DASH
    server.answers['rpc.fn_ai_manager_status'] ??= PLAN
    server.answers['rpc.fn_flow_ai_status'] ??= { connected: false, model: null, can_set: true }
    page = await partOf(LearningClient, {})
    await page.unfold()
  }

  it('says why the page cannot be read; a later failure keeps what is shown', async () => {
    server.answers['rpc.fn_learn_dashboard'] = NO
    await learning()
    expect(page.text()).toBe('Not allowed')
    await page.leave()
    server.answers['rpc.fn_learn_dashboard'] = DASH
    await learning()
    for (const said of ['EMAIL · No answer', 'needs 7 more', 'HIGH', 'ANOMALY', 'timing 2', '2026-1276543'])
      expect(page.text()).toContain(said)
    server.answers['rpc.fn_learn_dashboard'] = NO
    await page.press('REFRESH')
    expect(page.text()).toContain('Not allowed')
    expect(page.text()).toContain('Decree 5')
    server.answers['rpc.fn_learn_set_personal'] = NO
    await page.press('Learn from personal emails')
    expect(sent('fn_learn_set_personal')).toEqual({ p_on: true })
  })

  it('the plan says when it cannot be read; its limit is never saved empty', async () => {
    server.answers['rpc.fn_ai_manager_status'] = NO
    await learning()
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_ai_manager_status'] = PLAN
    await page.press('TRY AGAIN')
    await page.unfold()
    const limit = [...page.at.querySelectorAll('input')].find(i => i.value === '50') as HTMLInputElement
    limit.id = 'limit'
    await page.type('', '#limit')
    expect(page.button('SAVE')?.disabled).toBe(true)
    await page.type('8x0', '#limit')
    await page.press('SAVE')
    expect(sent('fn_ai_manager_set')).toEqual({ p_all_shared_email: null, p_email_cap: 80 })
    server.answers['rpc.fn_ai_manager_set'] = NO
    await page.press('Read every shared-mailbox email')
    expect(page.text()).toContain('Not allowed')
  })

  it('the AI key is saved or removed, never shown again', async () => {
    await learning()
    expect(page.button('SAVE KEY')?.disabled).toBe(true)
    await named('Anthropic API key', ' invented ')
    server.answers['rpc.fn_set_ai_key'] = NO
    await page.press('SAVE KEY')
    expect(page.text()).toContain('Not allowed')
    delete server.answers['rpc.fn_set_ai_key']
    server.answers['rpc.fn_flow_ai_status'] = { connected: true, model: 'm', can_set: true }
    await page.press('SAVE KEY')
    expect(sent('fn_set_ai_key')).toEqual({ p_key: 'invented', p_model: null })
    expect(page.at.querySelector<HTMLInputElement>('[aria-label="Anthropic API key"]')?.value).toBe('')
    await page.press('REMOVE KEY')
    expect(sent('fn_set_ai_key')).toEqual({ p_key: '', p_model: null })
  })

  it('a new law flags shipments, which are reviewed one by one', async () => {
    await learning()
    await page.press('LOG AN UPDATE')
    await page.fill('TITLE', 'Circular 9')
    await page.fill('AUTHORITY', 'CBE')
    await page.fill('EFFECTIVE FROM', '2027-01-01')
    await page.fill('WHAT CHANGES', 'Form 4')
    await page.fill('RULE TAGS', 'ACI, form 4')
    const chip = (name: string) =>
      act(async () =>
        [...page.at.querySelectorAll<HTMLElement>('[aria-pressed]')].find(c => c.textContent === name)?.click(),
      )
    await chip('FOU')
    await chip('Org One')
    server.answers['rpc.fn_learn_legal_add'] = NO
    await page.press('LOG & FLAG SHIPMENTS')
    expect(page.at.querySelector('[role=dialog]')?.textContent).toContain('Not allowed')
    server.answers['rpc.fn_learn_legal_add'] = { flagged: 3 }
    await page.press('LOG & FLAG SHIPMENTS')
    expect(sent('fn_learn_legal_add')).toMatchObject({
      ...{ p_title: 'Circular 9', p_issued: null, p_effective: '2027-01-01', p_modules: ['FOU'], p_companies: ['c1'] },
    })
    expect(page.text()).toContain('3 open shipment(s) flagged')
    server.answers['rpc.fn_learn_legal_flags'] = [
      { shipment_id: 's1', reference: 'SHP-1', company: 'Mill', status: 'open' },
      { shipment_id: 's2', reference: 'SHP-2', company: 'Mill', status: 'reviewed' },
    ]
    await page.press('SHIPMENTS')
    await page.press('MARK REVIEWED')
    expect(sent('fn_learn_legal_review')).toEqual({ p_update: 'g1', p_shipment: 's1', p_reviewed: true })
    server.answers['rpc.fn_learn_legal_review'] = NO
    await page.press('REOPEN')
    expect(page.text()).toContain('Not allowed')
    await page.press('CLOSE')
    expect(page.at.querySelector('[role=dialog]')).toBeNull()
  })
})

describe('the first loading of the cache', () => {
  let session: object | null
  let mayMap = true
  let told: (event: string) => void
  const gate = async (path: string) => {
    vi.resetModules() // the pictures of the earth are asked once for each opening of the app
    const { default: BCacheGate } = await import('@/infra/cache/BCacheGate')
    backend.path = path
    window.history.replaceState(null, '', path)
    const onAuthStateChange = (to: typeof told) => {
      told = to
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    }
    const rpc = async () => ({ data: mayMap, error: null })
    backend.is = { rpc, auth: { onAuthStateChange, getSession: async () => ({ data: { session } }) } }
    page = await partOf(BCacheGate, {})
  }

  it('loads for a person who is signed in, and shows how far it is the first time', async () => {
    session = {}
    await gate('/home')
    expect(cache.sync).toHaveBeenCalledTimes(2)
    await vi.waitFor(() => expect(cache.warmWorld).toHaveBeenCalled())
    expect(page.text()).toBe('')
    await act(async () => cache.tell({ busy: true, done: 1, total: 4, first: true }))
    expect(page.text()).toContain('25%')
    await act(async () => cache.tell({ busy: true, done: 1, total: 4, first: false }))
    expect(page.text()).toBe('')
    await act(async () => void window.dispatchEvent(new Event('focus')))
    expect(cache.sync).toHaveBeenLastCalledWith(false)
    told('SIGNED_OUT')
    expect(cache.clearCache).toHaveBeenCalledTimes(1)
  })

  it('leaves out the pictures of the earth for who may not use My MAP', async () => {
    session = {}
    mayMap = false
    await gate('/home')
    await act(async () => {})
    expect(cache.sync).toHaveBeenCalled()
    expect(cache.warmWorld).not.toHaveBeenCalled()
    mayMap = true
  })

  it('is emptied where nobody is signed in', async () => {
    session = null
    await gate('/login')
    expect([cache.sync.mock.calls.length, cache.clearCache.mock.calls.length]).toEqual([0, 1])
    await page.leave()
    await gate('/home')
    expect(cache.clearCache).toHaveBeenCalledTimes(2)
    expect(cache.warmWorld).not.toHaveBeenCalled()
  })
})

it('the COLUMNS button follows the table under the pointer, and stays while its list is open', async () => {
  const s = await screenOf(() => useTableUnderPointer('/home'))
  document.body.insertAdjacentHTML(
    'beforeend',
    '<div id="z"><table data-tk="goods"><tbody><tr><td>1</td></tr></tbody></table><p>x</p></div>',
  )
  const table = document.querySelector('table') as HTMLTableElement
  table.getBoundingClientRect = () => ({ left: 0, right: 100, top: 50, bottom: 90 }) as DOMRect
  const over = (what: string, type: string, x = 0, y = 60) =>
    s.does(() => {
      const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })
      document.querySelector(what)?.dispatchEvent(e)
    })
  await over('#z td', 'pointermove')
  expect(s.now.is.active).toEqual({ h: 'goods', top: 50, end: window.innerWidth }) // measured from the right
  document.documentElement.dir = 'rtl'
  await over('#z td', 'pointermove')
  expect(s.now.is.active).toEqual({ h: 'goods', top: 50, end: 0 }) // in Arabic from the left
  document.documentElement.dir = 'ltr'
  await over('#z p', 'pointermove', 110, 95) // near: still the table's
  expect(s.now.is.active).not.toBeNull()
  await s.does(h => h.setOpen(true))
  await over('#z p', 'pointermove', 900, 900)
  await over('body', 'scroll')
  expect(s.now.is.active).not.toBeNull()
  await over('#z p', 'pointerdown')
  expect(s.now.is.open).toBe(false)
  await over('#z p', 'pointermove', 900, 900)
  expect(s.now.is.active).toBeNull()
  await over('#z td', 'pointermove')
  await over('body', 'scroll')
  expect(s.now.is.active).toBeNull()
  document.querySelector('#z')?.remove()
  await s.leave()
})

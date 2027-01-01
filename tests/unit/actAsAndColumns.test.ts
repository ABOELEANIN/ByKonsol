// @vitest-environment jsdom
// Acting for others, the portal search, logistics directors, an organization's own columns, one of the goods, steps of a
// template and their documents, the days at a port, the choice of the language, and the pages of quotations and orders.
import { readFileSync } from 'node:fs'
import { act, type FunctionComponent, type ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({
  db: {} as object,
  me: null as object | null,
  path: '/home',
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
  orders: vi.fn(),
}))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.db }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.db }))
vi.mock('@/infra/session/me', () => ({ getMe: async () => now.me }))
vi.mock('@/features/orders', () => ({ OrdersClient: (p: object) => (now.orders(p), null) }))
vi.mock('next/navigation', () => ({
  usePathname: () => now.path,
  useRouter: () => now.router,
  notFound: () => {
    throw new Error('not found')
  },
  redirect: (to: string) => {
    throw new Error(`go to ${to}`)
  },
}))
import OrdersPage from '@/app/(dashboard)/orders/[kind]/page'
import QuotationsPage from '@/app/(dashboard)/shipments/[id]/quotations/page'
import { GET } from '@/app/api/search/route'
import LanguageGate, { chooseLanguage, LanguageChip } from '@/components/landing/LanguageGate'
import ActAsBar from '@/features/access/components/ActAs'
import { ACT_OPEN } from '@/features/access/components/actAsShared'
import { ExportCheck } from '@/features/customs/components/custody/origin/ExportCheck'
import { Agreements, SavedResults } from '@/features/customs/components/custody/origin/OriginLists'
import { DirectorsAdmin } from '@/features/director/components/DirectorsAdmin'
import StepDocs from '@/features/flows/components/StepDocs'
import StepEditForm from '@/features/flows/components/StepEditForm'
import { ItemDrawer } from '@/features/items/components/item/ItemDrawer'
import CompanyColumnsButton, {
  CompanyFields,
  CompanyValues,
  withCompanyCols,
} from '@/features/master-data/components/CompanyColumns'
import { COLUMN_SOURCES } from '@/features/master-data/lib/columnSources'
import { TableHead } from '@/features/master-data/components/tables/TableHead'
import { TableList } from '@/features/master-data/components/tables/TableList'
import { setClock } from '@/features/my-map/lib/clock'
import { PortDaysLine, ShipPortDays } from '@/features/my-map/components/ship/ShipPortDays'
import type { Db } from '@/infra/supabase/types'

const NO = { error: { message: 'Not allowed' } }
const DAY = 86_400_000
let server: ReturnType<typeof fakeDb>
let page: { leave: () => Promise<unknown> } | null
const start = (answers: Record<string, unknown> = {}) => {
  server = fakeDb(answers)
  now.db = server.db
}
const db = () => server.db as unknown as Db
const wait = (ms: number) => act(async () => void (await new Promise(r => setTimeout(r, ms))))
/** A part drawn with only the values that it reads. */
const draw = async (Part: unknown, props: object = {}) => {
  const p = await partOf(Part as FunctionComponent<object>, props)
  page = p
  await p.unfold()
  return p
}
const drawn = async (made: Promise<ReactElement>) => {
  const element = await made
  return draw(() => element)
}
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click())
const sent = (name: string) => server.calls.filter(c => c.on === `rpc.${name}`).map(c => c.value)
const place = { href: '', search: '', reload: vi.fn(), replace: vi.fn() }
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(now, { me: { isPlatformAdmin: true, tenant_id: 't1' }, path: '/home' })
  Object.assign(place, { href: '', search: '' })
  vi.stubGlobal('location', place)
  page = null
  start()
})
afterEach(async () => {
  await page?.leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
  sessionStorage.clear()
})

describe('acting for somebody else', () => {
  const CUSTOMERS = [
    { customer_id: 'c1', name: 'North', manager: 'Mona' },
    { customer_id: 'c2', name: 'South', manager: null },
  ]
  const PARTIES = [{ organization_id: 'o1', prt_code: 'V1', name: 'Yarn Mill', country: 'EG' }]
  const state = (st: object, more: object = {}) =>
    start({
      'rpc.fn_act_as_current': { types: ['VND', 'CUS'], active: false, ...st },
      'rpc.fn_act_as_customers': CUSTOMERS,
      'rpc.fn_act_as_parties_v2': PARTIES,
      'rpc.fn_act_as_parties_for_v2': PARTIES,
      ...more,
    })
  const opened = async () => {
    const p = await draw(ActAsBar)
    await act(async () => void window.dispatchEvent(new Event(ACT_OPEN)))
    await wait(300)
    return p
  }

  it('is not offered to who may not', async () => {
    state({ types: [] })
    expect((await opened()).text()).toBe('')
  })

  it('an admin picks the customer first, then becomes its manager', async () => {
    state({ platform: true, internal_ok: true })
    now.path = '/templates'
    const p = await opened()
    expect(p.text()).toContain('Choose the Portal Customer you are working for')
    expect(p.text()).toContain('Yarn Mill')
    await p.type('c2', 'select')
    await p.press('CUSTOMER')
    await p.type('yarn', '[aria-label="Search customer name or code"]')
    await wait(300)
    expect(sent('fn_act_as_parties_for_v2').at(-1)).toEqual({ p_customer: 'c2', p_type: 'CUS', p_q: 'yarn' })
    await p.press('ACT AS ITS LOGISTICS MANAGER')
    expect(sent('fn_act_as_manager_start')).toEqual([{ p_customer: 'c2' }])
    expect(now.router.push).toHaveBeenCalledWith('/templates?company=c2')
    expect(p.at.querySelector('[role=dialog]')).toBeNull()
  })

  it('the Super Admin becomes Portal Admin and comes back with STOP', async () => {
    state({ platform: true, admin_ok: true })
    const p = await opened()
    await p.press('ACT AS PORTAL ADMIN')
    expect([sent('fn_act_as_admin_start').length, place.href]).toEqual([1, '/home'])
    state({ platform: true, admin_ok: true, admin_active: true })
    const bar = await opened()
    expect(bar.text()).toContain('ACTING AS PORTAL ADMIN')
    expect(bar.text()).not.toContain('ACT AS PORTAL ADMIN')
    await bar.press('STOP')
    expect(sent('fn_act_as_admin_stop')).toHaveLength(1)
  })

  it('a manager in the name of a customer goes on from the bar, and stops there', async () => {
    state({ platform: true, manager_customer_id: 'c1', manager_customer_name: 'North', manager_names: 'Mona' })
    now.path = '/templates'
    const p = await draw(ActAsBar)
    expect(now.router.replace).toHaveBeenCalledWith('/templates?company=c1')
    expect(p.text()).toMatch(/ACTING AS LOGISTICS MANAGERNorth · Mona/)
    await p.press('ACT AS EXTERNAL ORGANIZATION')
    await wait(300)
    expect(p.text()).toContain("YOU ARE ACTING AS THIS PORTAL CUSTOMER'S LOGISTICS MANAGER")
    server.answers['rpc.fn_act_as_external_start'] = NO
    await p.press('AS EXTERNAL ADMIN')
    expect(p.at.querySelector('[role=dialog] [role=alert]')?.textContent).toBe('Not allowed')
    await p.press('CLOSE')
    expect(p.text()).toContain('Not allowed')
    await p.press('STOP')
    expect(now.router.push).toHaveBeenLastCalledWith('/templates')
  })

  it('says when acting has ended by itself, and reads the page again', async () => {
    state({ platform: true, manager_customer_id: 'c1', manager_customer_name: 'North' })
    const p = await draw(ActAsBar)
    expect(p.text()).not.toContain('ACT AS HAS ENDED')
    const look = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    await look()
    expect(now.router.refresh).not.toHaveBeenCalled()
    server.answers['rpc.fn_act_as_current'] = { types: ['VND', 'CUS'], active: false, platform: true }
    await look()
    await wait(20)
    expect(p.text()).toContain('ACT AS HAS ENDED')
    expect(p.text()).not.toContain('ACTING AS LOGISTICS MANAGER')
    expect(now.router.refresh).toHaveBeenCalledTimes(1)
    await p.press('OK')
    expect(p.text()).not.toContain('ACT AS HAS ENDED')
  })

  it('STOP says nothing about an end', async () => {
    state({ platform: true, manager_customer_id: 'c1', manager_customer_name: 'North' })
    const p = await draw(ActAsBar)
    server.answers['rpc.fn_act_as_current'] = { types: ['VND', 'CUS'], active: false, platform: true }
    await p.press('STOP')
    await wait(20)
    expect(p.text()).not.toContain('ACT AS HAS ENDED')
  })

  it('an external admin sees who one is, and STOP goes home', async () => {
    state({ active: true, as_admin: true, name: 'Yarn Mill', prt_code: 'V1', customer_name: 'North' })
    const p = await draw(ActAsBar)
    expect(p.text()).toMatch(/ACTING AS EXTERNAL ADMINYarn Mill · V1 · North/)
    await p.press('STOP')
    expect([sent('fn_act_as_stop').length, place.href]).toEqual([1, '/home'])
    // chosen as Logistics Manager: the button says where one goes
    state({ active: true, as_admin: true, name: 'Yarn Mill', back_to_manager: true })
    expect((await draw(ActAsBar)).text()).toContain('STOP · BACK TO LOGISTICS MANAGER')
  })

  it('a vendor covers the app with its own portal, and can be switched', async () => {
    state({ active: true, party_type: 'VND', organization_id: 'o9', name: 'Yarn Mill' })
    const p = await draw(ActAsBar)
    expect(p.text()).toContain('VENDOR PORTAL')
    await p.press('SWITCH EXTERNAL ORGANIZATION')
    await wait(300)
    await p.press('ACT AS')
    expect(sent('fn_act_as_start')).toEqual([{ p_company: 'o1', p_type: 'VND' }])
  })

  it('an internal user is switched from its own list', async () => {
    state({
      types: [],
      internal_ok: true,
      internal_user_id: 'u1',
      internal_user_name: 'Omar',
      internal_departments: 'Customs, Stock',
    })
    server.answers['rpc.fn_act_as_internal_users'] = [
      {
        user_id: 'u1',
        full_name: 'Omar',
        username: 'omar',
        portal_role: 'x',
        organization_id: 'a',
        organization_name: 'North',
      },
      {
        user_id: 'u2',
        full_name: 'Sara',
        portal_role: 'stakeholder_admin',
        organization_id: 'b',
        organization_name: 'South',
      },
    ]
    const p = await draw(ActAsBar)
    expect(p.text()).toContain('Omar · Customs, Stock')
    await p.press('SWITCH USER')
    await wait(300)
    expect(p.text()).toContain('Act as an internal user')
    expect(p.text()).toMatch(/Omar.*North.*CURRENT.*Sara.*South.*ADMIN/)
    await p.press('ACT AS')
    expect([sent('fn_act_as_internal_start'), place.href]).toEqual([[{ p_user: 'u2' }], '/home'])
  })
})

describe('the search of the portal', () => {
  const ask = async (q: string) => {
    const answer = await GET(new Request(`https://x/api/search?q=${encodeURIComponent(q)}`))
    return {
      status: answer.status,
      ...((await answer.json()) as { hits?: { type: string; sub?: string; href: string }[]; error?: string }),
    }
  }

  it('is for admins, from two letters on', async () => {
    now.me = null
    expect((await ask('yarn')).status).toBe(401)
    now.me = { isPlatformAdmin: false }
    expect((await ask('yarn')).status).toBe(403)
    now.me = { isPlatformAdmin: true }
    expect(await ask(' "y')).toMatchObject({ status: 200, hits: [] })
    expect(server.calls).toEqual([])
  })

  it('finds people, shipments, orders, processes and e-mails, with the name of their organization', async () => {
    start({
      'rpc.fn_companies': [{ id: 't1', name: 'North', tax_id: '9', company_type: 'trader', is_platform: false }],
      users: [
        {
          id: 'u1',
          full_name: 'Mona',
          portal_role: 'logistics_manager',
          tenant_id: 't1',
          username: 'mona',
          email: null,
          removed_at: null,
        },
        {
          id: 'u2',
          full_name: 'Omar',
          portal_role: null,
          tenant_id: null,
          username: null,
          email: 'o@x.y',
          removed_at: '2026-01-01',
        },
      ],
      portal_invites: [{ id: 'i1', full_name: 'Sara A', portal_role: 'odd', organization_id: 't1' }],
      shipments: [{ id: 's1', reference: null, description: 'Yarn', tenant_id: 't1', status: 'ACTIVE' }],
      purchase_orders: [
        { id: 'p1', order_no: 'PO 1', tenant_id: 't1', party_organization_id: 't1', order_date: '2026-01-01' },
      ],
      sales_orders: [{ id: 'o1', order_no: 'SO1', tenant_id: 't1', party_organization_id: null, order_date: null }],
      templates: [{ id: 'f1', name: 'Import', description: null }],
      departments: [{ id: 'd1', name: 'Customs', organization_id: 't1' }],
      email_threads: [{ id: 'e1', subject: null, from_address: null }],
    })
    const { hits = [] } = await ask('yarn')
    const of = (type: string) => hits.filter(h => h.type === type).map(h => h.sub ?? '')
    expect(of('Person').slice(0, 2)).toEqual([expect.stringContaining('North · mona'), 'o@x.y · REMOVED'])
    expect(of('Person')[2]).toBe('odd · North · AWAITING LOGIN')
    expect(of('Process')).toEqual([''])
    expect(of('Shipment')).toEqual(['Yarn · North · ACTIVE'])
    expect(of('Purchase order')).toEqual(['North · North · 2026-01-01'])
    expect(of('Department')).toEqual(['North'])
    expect(hits.find(h => h.type === 'Email')).toMatchObject({ title: '(no subject)', href: '/inbox?thread=e1' })
  })

  it('does not say "nothing found" when a list could not be read', async () => {
    start({ shipments: NO })
    expect((await ask('yarn')).status).toBe(503)
  })
})

describe('logistics directors', () => {
  const DIRS = [
    {
      ...{ user_id: 'u1', full_name: 'Mona', username: 'mona', home: 'North', home_id: 'c1' },
      companies: [
        { id: 'c1', is_lm: true },
        { id: 'c2', is_lm: false },
      ],
    },
  ]
  const CUSTOMERS = [
    { id: 'c1', name: 'North' },
    { id: 'c2', name: 'South' },
    { id: 'c3', name: 'East' },
  ]

  it('get their organizations, keep what is not saved, and take a seat', async () => {
    start({
      'rpc.fn_director_list': DIRS,
      'rpc.fn_companies': CUSTOMERS,
      'rpc.fn_director_people': [
        { id: 'p1', full_name: 'Sara', is_active: true, portal_role: 'logistics_manager' },
        { id: 'p2', full_name: 'Gone', is_active: false },
        { id: 'p3', full_name: 'Already', is_active: true, portal_role: 'logistics_director' },
      ],
    })
    const onChange = vi.fn()
    const p = await draw(DirectorsAdmin, { onChange })
    const ticks = () => [...p.at.querySelectorAll<HTMLInputElement>('input[type=checkbox]')]
    expect(ticks().map(t => [t.checked, t.disabled])).toEqual([
      [true, true],
      [true, false],
      [false, false],
    ])
    await click(ticks()[1])
    await click(ticks()[2])
    await p.press('SET AS ITS LM')
    expect(sent('fn_director_take_lm')).toEqual([{ p_company: 'c2', p_director: 'u1' }])
    expect(ticks().map(t => t.checked)).toEqual([true, false, true]) // read again, not saved yet
    await p.press('SAVE ORGANIZATIONS')
    expect(sent('fn_director_set_companies')).toEqual([{ p_user: 'u1', p_companies: ['c1', 'c3'] }])
    await p.type('c2', '[aria-label="Choose an organization"]')
    expect([...p.at.querySelectorAll('[aria-label="Choose a person"] option')].map(o => o.textContent)).toEqual([
      ...['Choose a person', 'Sara (LM)'],
    ])
    await p.type('p1', '[aria-label="Choose a person"]')
    await p.press('MAKE LOGISTICS DIRECTOR')
    expect(sent('fn_director_make')).toEqual([{ p_user: 'p1', p_on: true }])
    for (const name of ['make', 'take_lm', 'set_companies', 'people']) server.answers[`rpc.fn_director_${name}`] = NO
    for (const button of ['STOP AS DIRECTOR', 'SET AS ITS LM', 'SAVE ORGANIZATIONS']) {
      await p.press(button)
      expect(p.text()).toContain('Not allowed')
    }
    expect(onChange).toHaveBeenCalled()
  })

  it('none yet, and why there is no list', async () => {
    start({ 'rpc.fn_director_list': [], 'rpc.fn_companies': [] })
    const p = await draw(DirectorsAdmin, { embedded: true })
    expect(p.text()).toContain('No Logistics Directors yet.')
    await p.leave()
    start({ 'rpc.fn_director_list': NO })
    const none = await draw(DirectorsAdmin)
    expect(none.text()).toContain('Not allowed')
    expect(none.text()).not.toContain('No Logistics Directors yet.')
  })
})

describe('columns of the organization', () => {
  const INFO = {
    ...{ can_edit: true, mandatory: [{ key: 'CODE' }] },
    custom: [
      { id: 'k1', label: 'Grade', type: 'list', options: ['A', 'B'], required: true },
      { id: 'k2', label: 'Odd', type: 'odd' },
    ],
  }

  it('are added, changed and removed; its own columns of ByKONSOL are locked', async () => {
    start({ 'rpc.fn_table_columns': INFO })
    const sure = vi.fn(() => false)
    vi.stubGlobal('confirm', sure)
    const onChanged = vi.fn()
    const p = await draw(CompanyColumnsButton, { code: 'itm', onChanged })
    await p.press('+ COLUMNS')
    expect(p.text()).toMatch(/GOODS & SERVICES · COLUMNS.*Grade \*LIST.*OddODD.*CODE/)
    await p.press('+ ADD COLUMN')
    await p.press('SAVE COLUMN')
    expect(p.text()).toContain('Give the column a name')
    await p.type('Size', '[placeholder^="Column name"]')
    await p.type('list', '[aria-label="Type"]')
    await p.press('SAVE COLUMN')
    expect(p.text()).toContain('Type the list choices')
    await p.type('S, ,M', '[placeholder^="Choices"]')
    await click(p.at.querySelector('input[type=checkbox]'))
    await p.press('SAVE COLUMN')
    expect(sent('fn_table_column_save')[0]).toMatchObject({
      p_target: 'ITM',
      p_label: 'Size',
      p_options: ['S', 'M'],
      p_required: true,
    })
    expect(p.text()).toContain('Size saved')
    await p.press('EDIT')
    expect(p.text()).toContain('EDIT COLUMN')
    server.answers['rpc.fn_table_column_save'] = NO
    await p.press('SAVE COLUMN')
    expect(p.text()).toContain('Not allowed')
    await p.press('REMOVE')
    expect(sent('fn_table_column_remove')).toEqual([])
    sure.mockReturnValue(true)
    await p.press('REMOVE')
    expect([sent('fn_table_column_remove'), p.text().includes('EDIT COLUMN')]).toEqual([[{ p_id: 'k1' }], false])
    server.answers['rpc.fn_table_column_remove'] = NO
    await p.press('REMOVE')
    expect(p.text()).toContain('Not allowed')
    await act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(p.at.querySelector('[role=dialog]')).toBeNull()
    expect(onChanged).toHaveBeenCalledTimes(2)
    await p.show({ code: 'ODD' })
    expect(p.text()).toBe('')
  })

  it('can take their values from a list that is approved, and only from one', async () => {
    const place = { id: 'k3', label: 'Dock', type: 'lookup', options: { table: 'LOC' } }
    start({ 'rpc.fn_table_columns': { ...INFO, custom: [place] } })
    const p = await draw(CompanyColumnsButton, { code: 'PO' })
    await p.press('+ COLUMNS')
    expect(p.text()).toContain('DockLOOKUPLocations & Sites')
    await p.press('+ ADD COLUMN')
    await p.type('Country', '[placeholder^="Column name"]')
    await p.type('lookup', '[aria-label="Type"]')
    await p.press('SAVE COLUMN')
    expect(p.text()).toContain('Choose the list the values come from')
    expect(sent('fn_table_column_save')).toEqual([])
    await p.type('CNT', '[aria-label="List the values come from"]')
    await p.press('SAVE COLUMN')
    expect(sent('fn_table_column_save')[0]).toMatchObject({ p_type: 'lookup', p_options: { table: 'CNT' } })
    await p.press('EDIT')
    expect(p.at.querySelector<HTMLSelectElement>('[aria-label="List the values come from"]')?.value).toBe('LOC')
    await p.leave()
  })

  it('offer the same ten lists as the database', () => {
    const sql = readFileSync('supabase/migrations/20261229150000_lookup_columns.sql', 'utf8')
    const own = (yes: boolean) =>
      [...sql.matchAll(/\('([A-Z]{3})', (true|false)\)/g)].filter(m => (m[2] === 'true') === yes)
    const codes = (group: RegExp) => COLUMN_SOURCES.filter(s => group.test(s.group)).map(s => s.value)
    expect(codes(/Shared/)).toEqual(own(false).map(m => m[1]))
    expect(codes(/Your/)).toEqual(own(true).map(m => m[1]))
  })

  it('of the type Lookup ask the database by the column, never by a table', async () => {
    start({ 'rpc.fn_column_lookup': [{ row_key: 'NILE-DOCK', data: { name: 'Dock' } }] })
    const col = {
      id: 'k3',
      col_key: 'X_D',
      label: 'Dock',
      col_type: 'lookup',
      options: [],
      is_required: false,
      position: 1,
    }
    const onChange = vi.fn()
    const p = await draw(CompanyFields, { cols: [col], values: { X_D: 'OLD' }, onChange })
    await vi.waitUntil(() => act(async () => !!p.at.querySelector('[aria-label="Dock"]')), 5000) // the picker loads by itself
    const field = p.at.querySelector<HTMLInputElement>('[aria-label="Dock"]')
    expect(field?.closest('label')).toBeNull()
    expect(sent('fn_column_lookup')[0]).toEqual({ p_column: 'k3', p_key: 'OLD', p_q: null, p_limit: 1 })
    await click(p.at.querySelector('[aria-label="Clear"]'))
    expect(onChange).toHaveBeenCalledWith({ X_D: '' })
    await p.type('DOCK', '[aria-label="Dock"]')
    await vi.waitUntil(() => act(async () => !!p.at.querySelector('[role="option"]')), 5000)
    await act(async () =>
      p.at.querySelector('[role="option"]')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })),
    )
    expect(onChange).toHaveBeenLastCalledWith({ X_D: 'NILE-DOCK' })
    await p.leave()
  })

  it('are filled in and shown by their kind', async () => {
    const onChange = vi.fn()
    const col = (col_key: string, col_type: string, more: object = {}) => ({
      col_key,
      label: col_key,
      col_type,
      options: [],
      is_required: false,
      ...more,
    })
    const cols = [
      ...[
        col('A', 'yesno', { is_required: true }),
        col('B', 'list', { options: ['x'] }),
        col('D', 'date'),
        col('N', 'number'),
      ],
    ]
    const p = await draw(CompanyFields, { cols, values: { N: 1 }, onChange })
    expect(p.text()).toContain('A *')
    await p.type('Y', '[aria-label="A"]')
    await p.type('2', '[aria-label="N"]')
    expect(onChange.mock.calls).toEqual([[{ N: 1, A: 'Y' }], [{ N: '2' }]])
    expect(p.at.querySelector<HTMLInputElement>('[aria-label="D"]')?.type).toBe('date')
    await p.leave()
    const shown = await draw(CompanyValues, { cols, values: { A: 'N', B: 'x', D: '' } })
    expect(shown.text()).toBe('ANoBx')
    await shown.show({ cols, values: null })
    expect(shown.text()).toBe('')
  })

  it('stand beside the columns of the table they belong to', async () => {
    start({
      organization_columns: [
        { id: 'k', target: 'ITM', col_key: 'X_G', label: 'Grade', col_type: 'list', options: ['A'], is_required: true },
      ],
    })
    const tables = [
      { code: 'ITM', cols: [{ n: 'CODE' }, { n: 'X_OLD', cx: true }] },
      { code: 'LOC', cols: [] },
    ]
    const [goods, places] = await withCompanyCols(db(), tables, 't1')
    expect(goods.cols).toEqual([
      { n: 'CODE' },
      { n: 'X_G', t: 'list', list: ['A'], req: true, cx: true, label: 'Grade' },
    ])
    expect(places).toBe(tables[1])
    expect(await withCompanyCols(db(), tables, null)).toBe(tables)
    start({ organization_columns: [] })
    expect(await withCompanyCols(db(), tables, 't1')).toBe(tables)
  })
})

describe('the lists of Master Data', () => {
  const table = (id: string, more: object = {}) => ({
    ...{
      id,
      code: id.toUpperCase(),
      title: `List ${id}`,
      grp: 'Trade',
      kind: 'Lookup',
      descr: 'Codes',
      cols: [{ n: 'CODE' }, { n: 'X', cx: true }],
    },
    ...{ key_cols: [], scope: 'portal', tenant_id: null, access: { lm: 'R', int: 'W', ext: '' }, ...more },
  })
  const model = (more: object = {}) => ({
    ...{
      tables: [table('cur'), table('own', { scope: 'company' })],
      sel: null,
      counts: null,
      failed: '',
      asked: true,
      only: false,
    },
    ...{
      choose: vi.fn(),
      setQ: vi.fn(),
      setImportOpen: vi.fn(),
      loadTables: vi.fn(),
      design: { open: vi.fn() },
      form: { open: vi.fn() },
      ...more,
    },
  })

  it('are found by words, group by group', async () => {
    const m = model({ counts: { cur: 1234 } })
    const p = await draw(TableList, { m, me: { isSuperAdmin: true } })
    expect(p.text()).toMatch(/TRADE1.*ORGANIZATION · TRADE1/)
    // the groups are open now
    expect(p.text()).toMatch(/CURList cur1,234.*OWNList own0/)
    await click([...p.at.querySelectorAll('button')].find(b => b.textContent?.startsWith('CURList')))
    expect(m.choose).toHaveBeenCalledWith('cur')
    await p.type('own', 'input')
    expect(p.text()).not.toContain('CUR')
    await p.press('+ NEW TABLE')
    await p.press('⇪ IMPORT EXCEL')
    expect([m.design.open.mock.calls[0][0].source, m.setImportOpen.mock.calls]).toEqual(['custom', [[true]]])
    await p.show({ m: model({ tables: [], sel: { id: 'cur' } }), me: { isSuperAdmin: true } })
    expect(p.text()).toContain('IMPORT THE MASTER DATA EXCEL')
    await p.show({ m: model({ tables: [], failed: 'No connection' }), me: {} })
    expect(p.text()).toContain('No connection')
    expect(p.text()).not.toContain('NO TABLES YET')
  })

  it('say who may do what, and are changed without the columns of the organization', async () => {
    const more = {
      levels: { cur: 'R' },
      total: 1,
      q: 'x',
      canWrite: true,
      writeTenant: 't1',
      companyName: () => 'North',
    }
    const m = model(more)
    const p = await draw(TableHead, { m, sel: table('cur'), me: { isPlatformAdmin: true, isSuperAdmin: true } })
    expect(p.text()).toMatch(/PORTAL REFERENCELOOKUPYOU: .*KEY CODE · 1 ROW MATCHING · 2 COLUMNS.*Codes/)
    await p.type('usd', 'input')
    await p.press('+ ROW')
    await p.press('TABLE')
    expect(m.setQ).toHaveBeenCalledWith('usd')
    expect(m.form.open.mock.calls[0][0]).toMatchObject({ row: null, tenant: 't1' })
    expect(m.design.open.mock.calls[0][0].cols).toEqual([{ n: 'CODE' }])
    const own = table('own', { scope: 'company', tenant_id: 't1', key_cols: ['A', 'B'], descr: '' })
    await p.show({ m: { ...m, total: 2, q: '', canWrite: false }, sel: own, me: {} })
    expect(p.text()).toMatch(/ORGANIZATION · NORTH.*KEY A \+ B · 2 ROWS · 2/)
    await p.show({ m, sel: { ...own, tenant_id: null }, me: {} })
    expect(p.text()).toContain('PER ORGANIZATION')
  })
})

describe('one of the goods', () => {
  const onSaved = vi.fn()
  const flash = vi.fn()
  const meta = {
    ...{
      can_write: true,
      organization_name: 'North',
      types: [{ code: 'RAW', name: 'Raw' }],
      uoms: [{ code: 'KGM', name: 'Kilo', class: 'Weight' }],
    },
    columns: [
      { key: 'g', label: 'Grade', type: 'list', options: ['A'], required: true },
      { key: 'n', label: 'Count', type: 'number' },
      { key: 'y', label: 'Checked', type: 'yesno' },
      { key: 'd', label: 'Day', type: 'date' },
    ],
  }
  const props = (row: object | null, more: object = {}) => ({
    ...{ row, meta: { ...meta, ...more }, supabase: db(), flash, tenant: 't1', onClose: vi.fn(), onSaved },
  })

  it('is new with its own columns, which are checked', async () => {
    const p = await draw(ItemDrawer, props(null))
    expect(p.button('SAVE')?.disabled).toBe(true)
    await p.fill('GOODS/SERVICE CODE', 'yarn 1')
    await p.fill('DESCRIPTION', 'Yarn')
    await p.press('SAVE')
    expect(flash).toHaveBeenLastCalledWith('Grade is required', false)
    await p.fill('GRADE', 'A')
    await p.fill('COUNT', 'x')
    await p.press('SAVE')
    expect(flash).toHaveBeenLastCalledWith('Count must be a number', false)
    for (const [field, value] of Object.entries({
      COUNT: '5',
      CHECKED: 'N',
      DAY: '2026-01-01',
      TYPE: 'RAW',
      'BASE UNIT': 'KGM',
    }))
      await p.fill(field, value)
    await p.fill('NET WEIGHT KG', '3')
    await p.fill('BARCODE', '400')
    await p.fill('STATUS', 'DRAFT')
    await click(p.at.querySelector('input[type=checkbox]'))
    start({ 'rpc.fn_item_save': NO })
    await p.show(props(null))
    await p.press('SAVE')
    expect([flash.mock.lastCall, onSaved.mock.calls]).toEqual([['Not allowed', false], []])
    start()
    await p.show(props(null))
    await p.press('SAVE')
    expect(sent('fn_item_save')[0]).toMatchObject({
      p_is_new: true,
      p_item: {
        ...{
          item_code: 'YARN 1',
          type_code: 'RAW',
          base_uom: 'KGM',
          net_weight_kg: '3',
          barcode: '400',
          status: 'DRAFT',
        },
        ...{ is_purchasable: false, attrs: { g: 'A', n: 5, y: false, d: '2026-01-01' } },
      },
    })
    expect(flash).toHaveBeenLastCalledWith('YARN 1 added')
  })

  it('that is approved keeps its type and unit; who may not write only reads', async () => {
    const row = {
      ...{
        item_code: 'YARN',
        description: 'Yarn',
        type_code: 'RAW',
        base_uom: 'KGM',
        status: 'ACTIVE',
        organization_uid: 'EG-1',
      },
      ...{ created_at: '2026-01-01', approved_at: '2026-01-02', attrs: { g: 'A', y: true } },
    }
    const p = await draw(ItemDrawer, props(row))
    expect(p.text()).toMatch(/TYPE · FIXED AFTER APPROVAL.*EG-1 · ADDED.*APPROVED/)
    await p.press('SAVE')
    expect(flash).toHaveBeenLastCalledWith('YARN saved')
    await p.leave()
    const read = await draw(
      ItemDrawer,
      props({ ...row, approved_at: null }, { can_write: false, organization_name: null }),
    )
    expect(read.text()).toContain('READ ONLY')
    expect(read.button('SAVE')).toBeUndefined()
    expect((read.box('CHECKED') as HTMLInputElement).value).toBe('Yes')
  })
})

describe('a step of a template', () => {
  it('is changed in a draft; it says how many departments have it', async () => {
    let draft: Record<string, unknown> = {}
    const m = {
      ...{
        saving: false,
        setEditingStepId: vi.fn(),
        saveStep: vi.fn(),
        deleteStep: vi.fn(),
        counts: { s1: { departments: 2 } },
      },
      ...{
        inputStyle: {},
        btnPrimary: {},
        btnGhost: {},
        btnDanger: {},
        setStepDraft: (f: (d: object) => object) => void (draft = { ...f(draft) }),
      },
    }
    const props = () => ({ m: { ...m, stepDraft: draft }, phaseId: 'p1', step: { id: 's1' } })
    const p = await draw(StepEditForm, props())
    expect(p.button('SAVE')?.disabled).toBe(true)
    await p.type('Book', '[aria-label="Step name"]')
    await p.type('24', 'input[type=number]')
    for (const tick of p.at.querySelectorAll('input[type=checkbox]')) await click(tick)
    p.at.querySelectorAll<HTMLInputElement>('input:not([type])')[1].id = 'descr'
    await p.type('By phone', '#descr')
    for (const list of p.at.querySelectorAll('select')) {
      list.id = 'choice'
      await p.type(list.options[1].value, '#choice')
      list.id = ''
    }
    expect(draft).toMatchObject({
      name: 'Book',
      sla_hours: 24,
      is_optional: true,
      is_external: true,
      is_milestone: true,
      description: 'By phone',
    })
    expect([draft.sender_party, draft.lsp_role].every(Boolean)).toBe(true)
    await p.show(props())
    await p.press('SAVE')
    await p.press('CANCEL')
    await p.press('DELETE (2 ASSIGNED)')
    expect([m.saveStep, m.deleteStep].map(f => f.mock.calls)).toEqual([[['p1', 's1']], [['p1', 's1']]])
    await p.type('', 'input[type=number]')
    expect(draft.sla_hours).toBeNull()
  })

  it('names the documents it needs', async () => {
    start({
      'rpc.fn_doc_types_list': {
        types: [
          { key: 'CI', label: 'Invoice' },
          { key: 'PL', label: 'Packing list' },
        ],
      },
    })
    const set = vi.fn()
    const value = [
      { key: 'CI', label: 'Old name', required: true },
      { key: 'ZZ', label: '' },
    ]
    const p = await draw(StepDocs, { nodeId: 'n1', value, set })
    expect(p.text()).toMatch(/1\.Invoice.*REQUIRED.*2\.ZZ \(not in your document types\)OPTIONAL/)
    await p.type('PL', 'select')
    await p.press('REQUIRED')
    await p.press('×')
    expect(set.mock.calls.map(c => c[0])).toEqual([
      [...value, { key: 'PL', label: 'Packing list', required: true }],
      [{ ...value[0], required: false }, value[1]],
      [value[1]],
    ])
    await p.leave()
    start({ 'rpc.fn_doc_types_list': NO })
    const none = await draw(StepDocs, { nodeId: 'n1', value: null, set, readOnly: true })
    expect(none.text()).toMatch(/Not allowed.*No documents yet/)
  })
})

describe('the days at a port', () => {
  const NOW = Date.parse('2026-12-20T00:00:00Z')
  const at = (days: number) => new Date(NOW - days * DAY).toISOString()
  const ship = (port: object) => ({
    s: { mode: 'SEA', port: { at: at(10), out: null, back: null, ...port } },
  })
  beforeEach(() => setClock(new Date(NOW - 30_000).toISOString()))
  afterEach(() => setClock(new Date().toISOString()))

  it.each([
    [
      { free: 14, store_free: 3, store_day: 5, store_cur: 'USD', store_src: 'Contract 1' },
      /STORAGE9 d 23:59:[34]\din storage.*DEMURRAGE4 d 00:00:[23]\duntil demurrage.*Charged days: 7.*Cost so far: 35 USD.*Contract: Contract 1/,
    ],
    [{ free: 4, store_free: 5 }, /5 d 23:59:[34]\din demurrage.*No price entered/],
    [{ free: 14, out: at(4), back: at(5) }, /days stored.*Returned in the free days/],
    [{}, /Free days not entered/],
  ])('%o', async (port, words) => {
    const p = await draw(ShipPortDays, ship(port))
    expect(p.text()).toMatch(words)
    await p.leave()
    const line = await draw(PortDaysLine, ship(port))
    expect(line.text() === '').toBe('back' in port)
  })

  it('an export was loaded in its free days', async () => {
    const { s } = ship({ free: 14, out: at(4), back: at(4), since: at(12) })
    expect((await draw(ShipPortDays, { s: { ...s, direction: 'EXPORT' } })).text()).toMatch(/Loaded in the free days/)
  })

  it('two timers for each container, which run', async () => {
    const box = (no: string, days: number) => ({
      no,
      size: 'CNDYGP-40HC',
      at: at(10),
      ends: at(-days),
      back: null,
      out: null,
    })
    const p = await draw(ShipPortDays, ship({ each: [box('TESTU0000011', 4), box('TESTU0000022', 2)] }))
    expect(p.text()).toMatch(
      /TESTU0000011 · CNDYGP-40HCSTORAGE.*DEMURRAGE.*TESTU0000022 · CNDYGP-40HCSTORAGE.*DEMURRAGE/,
    )
    const before = p.text()
    await wait(1100)
    expect(p.text()).not.toBe(before)
    await p.leave()
  })

  it('nothing before the ship is there', async () => {
    expect((await draw(ShipPortDays, { s: {} })).text()).toBe('')
  })
})

describe('the language', () => {
  it('is kept for the next visit and on the profile, then the page is read again', async () => {
    const p = await draw(LanguageGate, { suggested: 'fr' })
    await click(p.at.querySelector('button[lang=ar]'))
    await wait(10)
    expect(document.cookie).toContain('byk_lang=ar')
    expect([localStorage.getItem('byk_lang_chosen'), place.reload.mock.calls.length]).toEqual(['ar', 1])
    chooseLanguage('en', '/login')
    await wait(10)
    expect(place.replace).toHaveBeenCalledWith('/login')
  })

  it('is asked again from the button; a tab that has chosen is not asked', async () => {
    const p = await draw(LanguageChip, { locale: 'en' })
    expect(p.at.querySelector('.byk-lang-gate')).not.toBeNull()
    await p.leave()
    sessionStorage.setItem('byk_gate_tab', '1')
    const chip = await draw(LanguageChip, { locale: 'en' })
    expect(chip.at.querySelector('.byk-lang-gate')).toBeNull()
    await click(chip.at.querySelector('button[title="Change language"]'))
    expect([sessionStorage.getItem('byk_gate_tab'), place.reload.mock.calls.length]).toEqual([null, 1])
  })
})

describe('origin of goods', () => {
  it('of an export is checked, and only a result that is not kept yet can be saved', async () => {
    const calls = { change: vi.fn(), setReference: vi.fn(), check: vi.fn() }
    const home = {
      consumptions: [
        { consumption_id: 1, output_item: 'SHIRT', qty: 5, uom: 'PCE', as_of: '2026-01-01' },
        { consumption_id: 2, kind: 'REVERSAL' },
        { consumption_id: 3, reversed: true },
      ],
    }
    const props = (res: object | null, canEdit = true) => ({
      m: { homeV: home, canEdit },
      o: {
        busy: false,
        agreements: [{ value: 'QIZ', label: 'QIZ' }],
        exported: { form: { consumption_id: '', scheme_code: '', ex_works: '' }, reference: '', res, ...calls },
      },
    })
    const p = await draw(ExportCheck, props(null))
    expect([...p.at.querySelectorAll('select')[0].options].map(o => o.value)).toEqual(['', '1'])
    expect(p.button('SAVE RESULT')?.disabled).toBe(true)
    for (const [field, value] of Object.entries({
      EXPORT: '1',
      AGREEMENT: 'QIZ',
      'EX-WORKS VALUE': '90',
      REFERENCE: 'C-1',
    }))
      await p.fill(field, value)
    expect(calls.change.mock.calls.flat()).toEqual([
      { consumption_id: '1' },
      { scheme_code: 'QIZ' },
      { ex_works: '90' },
    ])
    await p.press('CHECK')
    const res = {
      qualifies: true,
      scheme_code: 'QIZ',
      item_code: 'SHIRT',
      hs_code: '6109',
      qty: 5,
      uom: 'PCE',
      as_of: '2026-01-01',
    }
    await p.show(props(res))
    await p.press('SAVE RESULT')
    expect(calls.check.mock.calls).toEqual([[false], [true]])
    await p.show(props({ ...res, qualifies: false, hs_code: null, determination_id: 8 }))
    expect(p.text()).toMatch(/DOES NOT QUALIFY.*SAVED AS #8/)
    expect(p.button('SAVE RESULT')?.disabled).toBe(true)
    await p.show(props(null, false))
    expect(p.button('SAVE RESULT')).toBeUndefined()
  })

  it('has its saved results and the rules of each agreement', async () => {
    const results = [
      {
        id: 1,
        consumption_id: 4,
        item_code: 'SHIRT',
        scheme_code: 'QIZ',
        ex_works: 9,
        reference: 'C-1',
        qualifies: true,
      },
      { id: 2, lot_no: 'L1', item_code: 'YARN', scheme_code: 'EUR', qualifies: false },
    ]
    const p = await draw(SavedResults, { om: { results } })
    expect(p.text()).toMatch(/1#4SHIRTQIZ.*C-1QUALIFIES2L1YARN.*DOES NOT QUALIFY/)
    await p.show({ om: {} })
    expect(p.text()).toContain('NO RESULTS SAVED YET')
    await p.leave()
    const rule = { rule_set: 'A', rule_code: 'R1', group_code: 'EG', measure: 'MIN_PCT', pct: 35 }
    const rules = [rule, { ...rule, hs_prefix: '61', measure: 'MAX_PCT', provisional: true, source: 'Annex' }]
    const rows = await draw(Agreements, {
      om: { schemes: [{ scheme_code: 'QIZ', name_en: 'Zones', rules }, { scheme_code: 'EUR' }] },
    })
    expect(rows.text()).toMatch(/QIZ · ZonesA · R1 · EG AT LEAST 35%A · R1 · HS 61 · EG AT MOST 35%PROVISIONALAnnexEUR/)
  })
})

describe('pages that the server draws', () => {
  it('quotations of a shipment, with their lines', async () => {
    const quotation = { id: 'q', lsp_name: 'Line A', lsp_role: 'CARRIER', currency: 'USD', submitted_at: '2026-01-01' }
    const lines = [{ type: 'Freight', desc: 'Sea', amount: 900 }, { type: 'Fee' }]
    const quotations = [
      { ...quotation, total_rate: 950, rate_lines: lines },
      { ...quotation, id: 'r', total_rate: null, rate_lines: null },
    ]
    const open = (v_shipments: object | null, list: object[] = quotations) => {
      start({ v_shipments, quotations: list })
      return QuotationsPage({ params: Promise.resolve({ id: 'abcdefghij' }) })
    }
    const p = await drawn(open({ id: 's', reference: null, module_code: null, tenant_id: null }))
    expect(p.text()).toMatch(/ABCDEFGH.*2 QUOTATIONS RECEIVED.*USD 950\.00.*Freight — SeaUSD 900\.00FeeUSD 0\.00/)
    await p.leave()
    const one = await drawn(open({ id: 's', reference: 'IM-1', module_code: 'FIN' }, [quotations[0]]))
    expect(one.text()).toMatch(/IM-1.*1 QUOTATION RECEIVED/)
    await expect(open(null)).rejects.toThrow('not found')
  })

  it('orders know who may change them; the organizations are for admins only', async () => {
    const open = (kind: string) => OrdersPage({ params: Promise.resolve({ kind }), searchParams: Promise.resolve({}) })
    const answers = {
      'rpc.fn_companies': [{ id: 'c1', name: 'North', tax_id: null }],
      'rpc.fn_mdx_lookup': [],
    }
    start(answers)
    await drawn(open('purchase'))
    expect(now.orders.mock.calls[0][0]).toMatchObject({
      kind: 'PO',
      isManager: true,
      companies: [{ id: 'c1', name: 'North', tax_id: '' }],
    })
    now.me = { isPlatformAdmin: false, portal_role: 'internal', tenant_id: 't1', organization_name: 'North' }
    await drawn(open('sales'))
    expect(now.orders.mock.lastCall?.[0]).toMatchObject({
      kind: 'SO',
      isManager: false,
      companies: [],
      companyName: 'North',
    })
    await expect(open('odd')).rejects.toThrow('not found')
    now.me = null
    await expect(open('sales')).rejects.toThrow('go to /login')
  })
})

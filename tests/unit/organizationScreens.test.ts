// @vitest-environment jsdom
// Screens around an organization: registrations, departments, managers and directors, order entry, people and the menu.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import CompanyDepartments from '@/features/company/components/CompanyDepartments'
import { ChipPick, Chips, IdFields, Invites, PersonActions, RoleBadge } from '@/features/company/components/PeopleParts'
import type { PeopleAdmin } from '@/features/company/components/usePeopleAdmin'
import { DirectorsAdmin } from '@/features/director/components/DirectorsAdmin'
import LmLdClient from '@/features/director/components/LmLdClient'
import { MenuTree } from '@/features/navigation/components/side/MenuTree'
import OrderEntrySettings, {
  OrderEntryNote,
  SettingsCollapse,
  useOrderEntryMode,
} from '@/features/orders/components/OrderEntry'
import NewRegistrations from '@/features/signup/components/NewRegistrations'
import { fakeDb, type Call } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/x' }))

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  localStorage.clear()
})
const refused = { error: { message: 'Not allowed' } }
type Part = Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const buttons = (part: Part, name: string) =>
  [...part.at.querySelectorAll<HTMLButtonElement>('button')].filter(b => b.textContent?.trim() === name)
const click = (el: HTMLElement) => act(async () => el.click())

const person = (id: string, more: object = {}) => ({
  ...{ id, organization_name: `Firm ${id}`, country_code: 'EG', tax_id: '1', tax_fits: true, full_name: 'Mona' },
  ...{ email: `${id}@example.com`, modules: [], extra_orgs: [], status: 'HELD', submitted_at: '2026-12-01', ...more },
})
const sends = () => {
  const post = vi.fn()
  const reply = { now: { ok: true } as object }
  vi.stubGlobal('fetch', async (_: string, init: { body: string }) => {
    post(JSON.parse(init.body))
    return { ok: true, json: async () => reply.now }
  })
  return { post, reply }
}

it('a decision on one registration leaves the words typed for another', async () => {
  server.answers['rpc.fn_signup_list'] = [
    person('a', { hold_reason: 'NAME', match: { name: 'Old firm', account: 'customer' } }),
    person('b', { hold_reason: 'TAX', match: { name: 'ByKonsol', account: 'platform' }, tax_fits: false }),
  ]
  const { post, reply } = sends()
  const onChanged = vi.fn()
  const part = await partOf(NewRegistrations, { onChanged })
  await part.unfold()
  expect(part.text()).toContain('An organization with this name is already in ByKonsol: Old firm')
  expect(buttons(part, 'CREATE A NEW ORGANIZATION')).toHaveLength(1) // not for a Tax ID that exists
  expect(buttons(part, 'JOIN THE EXISTING ORGANIZATION')).toHaveLength(1) // not into the platform
  await click(buttons(part, 'ASK FOR INFORMATION')[1])
  await part.type('Which branch?')
  reply.now = { ok: false, error: 'Try later' }
  await click(buttons(part, 'CREATE A NEW ORGANIZATION')[0])
  expect(part.text()).toContain('Try later')
  expect(onChanged).not.toHaveBeenCalled()
  reply.now = { ok: true, mailed: false, skipped: ['Firm z'] }
  await click(buttons(part, 'CREATE A NEW ORGANIZATION')[0])
  expect(post).toHaveBeenLastCalledWith({ id: 'a', action: 'NEW', reason: '' })
  expect(part.text()).toContain('No email was sent')
  expect(part.text()).toContain(': Firm z')
  expect(part.at.querySelector('input')?.value).toBe('Which branch?')
  await part.press('SEND')
  expect(post).toHaveBeenLastCalledWith({ id: 'b', action: 'INFO', reason: 'Which branch?' })
  expect(part.at.querySelector('input')).toBeNull()
  await part.leave()
})

it('a role is given to a person whose organization exists', async () => {
  const extra = { organization_name: 'Two', tax_fits: true, exists: 'Two Ltd' }
  server.answers['rpc.fn_signup_list'] = [
    person('a', { status: 'ACTIVE', requested_role: 'LD', extra_orgs: [extra], modules: ['FIN'] }),
    person('b', { status: 'ACTIVE', manager: 'Omar' }),
  ]
  const { post } = sends()
  const part = await partOf(NewRegistrations, {})
  await part.unfold()
  expect(part.text()).toContain('Already in ByKonsol, will not be linked: Two Ltd')
  expect(part.text()).toContain('already has a Logistics Manager: Omar')
  await part.press('ASSIGN AS LOGISTICS MANAGER')
  expect(post).toHaveBeenLastCalledWith({ id: 'a', action: 'LM', reason: '' })
  await click(buttons(part, 'REJECT')[1])
  await part.press('CANCEL')
  expect(part.at.querySelector('input')).toBeNull()
  await part.leave()
})

const departments = async (isSuperAdmin: boolean) => {
  server.answers.departments = [
    { id: 'd1', name: 'Customs', is_default: true },
    { id: 'd2', name: 'Stores', is_default: false },
  ]
  server.answers.user_departments = [{ department_id: 'd1' }]
  server.answers['rpc.assignment_counts'] = (call: Call) => [
    { active_assignments: (call.value as { p_id: string }).p_id === 'd1' ? 2 : 0 },
  ]
  const onChanged = vi.fn()
  const props = { companyId: 'o1', companyName: 'Delta', isSuperAdmin, onChanged }
  const part = await partOf(CompanyDepartments, props)
  await part.unfold()
  return { part, onChanged }
}

it('a department with steps is only deleted by the Super Admin, who is told what goes with it', async () => {
  const { part } = await departments(false)
  expect(part.text()).toContain('1 MEMBER · 2 ASSIGNED STEPS')
  expect(buttons(part, 'DELETE')[0].disabled).toBe(true)
  await part.leave()
  const all = await departments(true)
  await click(buttons(all.part, 'DELETE')[0])
  expect(all.part.text()).toContain('still has 2 step assignment(s)')
  server.answers['rpc.fn_force_delete'] = refused
  await all.part.press('OVERRIDE AND DELETE')
  expect(all.part.text()).toContain('Not allowed')
  expect(all.onChanged).not.toHaveBeenCalled()
  delete server.answers['rpc.fn_force_delete']
  await all.part.press('OVERRIDE AND DELETE')
  expect(server.last('rpc.fn_force_delete', 'call')).toEqual({ p_kind: 'department', p_id: 'd1' })
  expect(all.onChanged).toHaveBeenCalledTimes(1)
  await all.part.leave()
})

it('a department is added, renamed, and deleted when it is free', async () => {
  const { part } = await departments(false)
  await part.press('+ NEW DEPARTMENT')
  expect(part.button('SAVE')?.disabled).toBe(true)
  await part.type(' Quality ')
  await part.press('SAVE')
  expect(server.last('departments', 'insert')).toMatchObject({ organization_id: 'o1', name: 'Quality' })
  await click(buttons(part, 'RENAME')[1])
  await part.type('Warehouse')
  server.answers['departments.update'] = [] // someone else deleted it
  await part.press('SAVE')
  expect(part.button('SAVE')).toBeDefined()
  server.answers['departments.update'] = [{ id: 'd2' }]
  await part.press('SAVE')
  expect(server.last('departments', 'update')).toMatchObject({ name: 'Warehouse' })
  await click(buttons(part, 'DELETE')[1])
  expect(part.text()).toContain('Its 0 member(s)')
  server.answers['departments.delete'] = [{ id: 'd2' }]
  await click(buttons(part, 'DELETE').at(-1)!)
  expect(server.writes()).toContain('departments.delete')
  await part.leave()
})

it('a count of steps that could not be read is not shown as none', async () => {
  const { part } = await departments(true)
  await part.leave()
  server.answers['rpc.assignment_counts'] = refused
  const again = await partOf(CompanyDepartments, { companyId: 'o1', companyName: 'Delta', isSuperAdmin: true })
  await again.unfold()
  expect(again.text()).toContain('Not allowed')
  expect(again.text()).not.toContain('Customs')
  await again.leave()
})

it('the Logistics Manager of an organization is chosen among its ordinary people', async () => {
  server.answers['rpc.fn_lmld_overview'] = [
    {
      id: 'o1',
      name: 'Delta',
      managers: [{ id: 'm', full_name: 'Omar', username: 'omar' }],
      directors: [],
      i_am_lm: false,
    },
    {
      id: 'o2',
      name: 'Omega',
      managers: [],
      director_lm: [],
      directors: [{ id: 'x', full_name: 'Sara' }],
      i_am_lm: true,
    },
  ]
  server.answers['rpc.fn_director_people'] = refused
  const part = await partOf(LmLdClient, { view: 'director' as const })
  expect(buttons(part, 'MAKE ME ITS LOGISTICS MANAGER')).toHaveLength(1)
  await part.press('SET LM')
  expect(part.text()).toContain('Not allowed')
  server.answers['rpc.fn_director_people'] = [
    { id: 'p1', full_name: 'Mona', username: 'mona', portal_role: 'stakeholder_user', is_active: true },
    { id: 'p2', full_name: 'Left', username: null, portal_role: 'stakeholder_user', is_active: false },
    { id: 'p3', full_name: 'Boss', username: null, portal_role: 'portal_admin', is_active: true },
  ]
  await part.press('SET LM')
  expect([...part.at.querySelectorAll('option')].map(o => o.value).filter(Boolean)).toEqual(['p1'])
  await part.type('p1')
  const sure = [...part.at.querySelectorAll('button')].find(
    b => b.closest('td') && b.textContent !== 'CANCEL' && !/LM$|MANAGER$/.test(b.textContent!),
  )!
  await click(sure)
  expect(server.last('rpc.fn_set_logistics_manager', 'call')).toEqual({ p_company: 'o2', p_user: 'p1' })
  expect(part.text()).toContain('Logistics Manager set')
  await part.leave()
  server.answers['rpc.fn_lmld_overview'] = refused
  const unread = await partOf(LmLdClient, { view: 'admin' as const })
  expect(unread.text()).toContain('Not allowed')
  expect(unread.text()).not.toContain('No organizations are linked')
  await unread.leave()
})

it('ticks for one director stay while another one is saved', async () => {
  const dir = (id: string) => ({ user_id: id, full_name: `Dir ${id}`, home: 'Home', home_id: 'h', companies: [] })
  server.answers['rpc.fn_director_list'] = [dir('a'), dir('b')]
  server.answers['rpc.fn_companies'] = [
    { id: 'o1', name: 'Delta' },
    { id: 'o2', name: 'Omega' },
  ]
  server.answers['rpc.fn_director_people'] = [
    { id: 'p1', full_name: 'Mona', portal_role: 'logistics_manager', is_active: true },
    { id: 'p2', full_name: 'Sara', portal_role: 'logistics_director', is_active: true },
  ]
  const part = await partOf(DirectorsAdmin, {})
  const ticks = () => [...part.at.querySelectorAll<HTMLInputElement>('input[type=checkbox]')]
  await click(ticks()[1]) // a: Omega
  await click(ticks()[2]) // b: Delta
  await click(buttons(part, 'SAVE ORGANIZATIONS')[0])
  expect(server.last('rpc.fn_director_set_companies', 'call')).toEqual({ p_user: 'a', p_companies: ['o2'] })
  expect(ticks().map(t => t.checked)).toEqual([false, false, true, false]) // a as the server has it, b still ticked
  await part.type('o1')
  expect(part.text()).toContain('Mona (LM)')
  expect(part.text()).not.toContain('Sara')
  await part.type('p1', '[aria-label="Choose a person"]')
  await part.press('MAKE LOGISTICS DIRECTOR')
  expect(server.last('rpc.fn_director_make', 'call')).toEqual({ p_user: 'p1', p_on: true })
  server.answers['rpc.fn_director_make'] = refused
  await part.press('STOP AS DIRECTOR')
  expect(server.last('rpc.fn_director_make', 'call')).toEqual({ p_user: 'a', p_on: false })
  expect(part.text()).toContain('Not allowed')
  await part.leave()
})

it('how orders are entered: one way stays on, and only the Logistics Manager sees it', async () => {
  server.answers['rpc.fn_order_entry_get'] = { po_mode: 'BOTH', so_mode: 'MANUAL', can_edit: true }
  const part = await partOf(OrderEntrySettings, {})
  const [poManual, poSource, soManual] = part.at.querySelectorAll<HTMLElement>('[role=switch]')
  await click(soManual)
  expect(part.text()).toContain('At least one way of entering orders must stay on')
  expect(part.button('SAVE')?.disabled).toBe(true)
  await click(poManual)
  server.answers['rpc.fn_order_entry_save'] = refused
  await part.press('SAVE')
  expect(part.text()).toContain('Not allowed')
  server.answers['rpc.fn_order_entry_save'] = { po_mode: 'SOURCE', so_mode: 'MANUAL' }
  await part.press('SAVE')
  expect(server.last('rpc.fn_order_entry_save', 'call')).toEqual({ p_po: 'SOURCE', p_so: 'MANUAL' })
  expect(part.button('SAVE')?.disabled).toBe(true)
  await click(poSource)
  expect(part.text()).toContain('At least one way')
  await part.leave()
  server.answers['rpc.fn_order_entry_get'] = { po_mode: 'BOTH', so_mode: 'BOTH', can_edit: false }
  const other = await partOf(OrderEntrySettings, {})
  expect(other.text()).toBe('')
  await other.leave()
  server.answers['rpc.fn_order_entry_get'] = { po_mode: 'BOTH', so_mode: 'BOTH', can_edit: true }
  const picked = await partOf<{ company?: string }>(OrderEntrySettings, { company: 'o2' })
  expect(server.last('rpc.fn_order_entry_get', 'call')).toEqual({ p_company: 'o2' })
  await click(picked.at.querySelector<HTMLElement>('[role=switch]')!)
  await picked.press('SAVE')
  expect(server.last('rpc.fn_order_entry_save', 'call')).toEqual({ p_po: 'SOURCE', p_so: 'BOTH', p_company: 'o2' })
  await picked.leave()
  server.answers['rpc.fn_order_entry_get'] = refused
  const unread = await partOf(OrderEntrySettings, {})
  expect(unread.text()).toContain('Not allowed')
  await unread.leave()
})

it('the order lists follow the setting of the organization, and tell when it was not read', async () => {
  const flash = vi.fn()
  server.answers['rpc.fn_order_entry_get'] = { po_mode: 'SOURCE', so_mode: 'MANUAL' }
  const po = await screenOf(() => useOrderEntryMode('o1', 'PO', flash))
  expect(po.now.is).toEqual({ mode: 'SOURCE', manual: false, source: true })
  await po.leave()
  const so = await screenOf(() => useOrderEntryMode('o1', 'SO', flash))
  expect(so.now.is).toEqual({ mode: 'MANUAL', manual: true, source: false })
  await so.leave()
  server.answers['rpc.fn_order_entry_get'] = refused
  const lost = await screenOf(() => useOrderEntryMode('o1', 'SO', flash))
  expect(lost.now.is.mode).toBe('BOTH')
  expect(flash).toHaveBeenCalledWith('Not allowed', false)
  await lost.leave()
  for (const [mode, kind, text] of [
    ['MANUAL', 'SO', 'Sales orders are entered by hand only'],
    ['MANUAL', 'PO', 'Purchase orders are entered by hand only'],
    ['SOURCE', 'SO', 'Sales orders are read from a source only'],
    ['SOURCE', 'PO', 'Purchase orders are read from a source only'],
    ['BOTH', 'PO', ''],
  ] as const) {
    const part = await partOf(OrderEntryNote, { mode, kind })
    expect(part.text()).toMatch(new RegExp(`^${text}`))
    await part.leave()
  }
})

it('a card of the settings closes from its heading and stays closed', async () => {
  const main = document.body.appendChild(document.createElement('main'))
  const card = '<div style="border:1px solid;border-top-left-radius:8px"><div>SYSTEM</div><p>Version</p></div>'
  main.innerHTML = card
  const first = await partOf(SettingsCollapse, {})
  const head = () => main.querySelector<HTMLElement>('[data-byk-col]')!
  expect(head().getAttribute('aria-expanded')).toBe('true')
  await click(head())
  expect(head().getAttribute('aria-expanded')).toBe('false')
  await first.leave()
  main.innerHTML = card
  const second = await partOf(SettingsCollapse, {})
  expect(head().getAttribute('aria-expanded')).toBe('false')
  const key = (name: string) =>
    act(async () => void head().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })))
  await key('a')
  expect(head().getAttribute('aria-expanded')).toBe('false')
  await key('Enter')
  expect(head().getAttribute('aria-expanded')).toBe('true')
  await second.leave()
  main.remove()
})

it('chips add and take away; the ID fields keep the country in capitals', async () => {
  const items = [
    { id: 'a', name: 'Air' },
    { id: 'b', name: 'Sea' },
  ]
  const onChange = vi.fn()
  const pick = await partOf(ChipPick, { items, value: ['a'], onChange, empty: 'NONE' })
  await pick.press('✓ Air')
  expect(onChange).toHaveBeenLastCalledWith([])
  await pick.press('Sea')
  expect(onChange).toHaveBeenLastCalledWith(['a', 'b'])
  await pick.show({ items: [], value: [], onChange, empty: 'NONE' })
  expect(pick.text()).toBe('NONE')
  await pick.leave()
  const [onAdd, onRemove] = [vi.fn(), vi.fn()]
  const chips = await partOf(Chips, { items, value: ['a', 'gone'], editable: true, onAdd, onRemove })
  await chips.press('Remove Air')
  expect(onRemove).toHaveBeenCalledWith('a')
  expect(chips.button('Remove ?')).toBeDefined()
  await chips.type('b')
  expect(onAdd).toHaveBeenCalledWith('b')
  await chips.show({ items, value: [], editable: false, onAdd, onRemove })
  expect(chips.text()).toBe('—')
  await chips.leave()
  const set = vi.fn()
  const id = await partOf(IdFields, { v: { id_type: 'PASSPORT' }, set })
  await id.type('eg', '[placeholder=EG]')
  expect(set).toHaveBeenLastCalledWith('id_country', 'EG')
  await id.type('X1', '[placeholder=A12345678]')
  expect(set).toHaveBeenLastCalledWith('id_number', 'X1')
  await id.leave()
})

it('a person has only the buttons that are allowed', async () => {
  const may = { makeDirector: true, makeManager: true, edit: true, resetPassword: true, switchOff: true, remove: true }
  const doing = ['makeDirector', 'makeManager', 'openEdit', 'setResetting', 'toggleActive', 'setRemoving', 'openLogin']
  const a = {
    ...Object.fromEntries([...doing, 'cancelInvite'].map(n => [n, vi.fn()])),
    rights: (p: { can?: object }) => p.can ?? may,
    roleLabel: (r: string) => r,
    inviteRights: (i: { id: string }) => ({ login: i.id !== 'i3', remove: i.id === 'i1' }),
    invites: [
      {
        id: 'i1',
        full_name: 'Mona',
        national_id: null,
        passport_number: 'P1',
        nationality: 'EG',
        username: 'mona',
        portal_role: 'stakeholder_user',
      },
      { id: 'i2', full_name: 'Omar', national_id: '2', portal_role: null },
      { id: 'i3', full_name: 'Sara' },
    ],
    internal: false,
  } as unknown as PeopleAdmin
  type P = Parameters<typeof PersonActions>[0]['p']
  const p = { id: 'p', portal_role: 'stakeholder_user', is_active: true } as P
  const part = await partOf(PersonActions, { a, p, directors: true })
  for (const name of ['MAKE LD', 'MAKE LM', 'EDIT', 'RESET PASSWORD', 'DEACTIVATE', 'REMOVE']) await part.press(name)
  expect(a.makeDirector).toHaveBeenCalledWith('p')
  expect(a.makeManager).toHaveBeenCalledWith('p')
  for (const done of [a.openEdit, a.setResetting, a.toggleActive, a.setRemoving]) expect(done).toHaveBeenCalledWith(p)
  await part.show({ a, p: { ...p, portal_role: 'logistics_director', is_active: false }, directors: true })
  expect(part.button('MAKE LM')).toBeUndefined()
  expect(part.button('REACTIVATE')).toBeDefined()
  await part.show({ a, p: { ...p, can: { restore: true } } as P, directors: false })
  expect(part.text()).toBe('RESTORE')
  await part.leave()

  const invites = await partOf(Invites, { a })
  await invites.unfold()
  expect(invites.text()).toContain('EG P1 (passport)')
  expect(buttons(invites, 'CREATE LOGIN')).toHaveLength(2)
  await invites.press('CREATE LOGIN')
  await invites.press('REMOVE')
  expect(a.openLogin).toHaveBeenCalledWith(a.invites[0])
  expect(a.cancelInvite).toHaveBeenCalledWith(a.invites[0])
  await invites.show({ a: { ...a, invites: [] } as PeopleAdmin })
  expect(invites.text()).toBe('')
  await invites.leave()
  const badge = await partOf(RoleBadge, { a, role: null })
  expect(badge.text()).toBe('')
  await badge.leave()
})

it('the menu: the group of the open page cannot be closed, a closed one says how many pages it has', async () => {
  const link = (href: string) => ({ type: 'link', item: { href, label: href, icon: '•' } })
  const group = (key: string, ...children: object[]) => ({ type: 'group', key, label: key, color: '#38BDF8', children })
  const toggleGroup = vi.fn()
  const m = {
    ...{ open: true, path: '/orders', openGroups: {} as Record<string, boolean>, toggleGroup },
    tree: [link('/home'), group('TRADE', link('/orders')), group('DATA', link('/a'), group('MORE', link('/b')))],
  }
  type M = Parameters<typeof MenuTree>[0]['m']
  const part = await partOf(MenuTree, { m: m as unknown as M })
  const pages = () => [...part.at.querySelectorAll('a')].map(a => a.getAttribute('href'))
  expect(pages()).toEqual(['/home', '/orders'])
  const [trade, data] = part.at.querySelectorAll('button')
  await click(trade)
  expect(toggleGroup).not.toHaveBeenCalled()
  expect(data.textContent).toMatch(/2$/)
  await click(data)
  expect(toggleGroup).toHaveBeenCalledWith('DATA', false)
  await part.show({ m: { ...m, openGroups: { DATA: true, MORE: true } } as unknown as M })
  expect(pages()).toEqual(['/home', '/orders', '/a', '/b'])
  await part.show({ m: { ...m, open: false } as unknown as M }) // the narrow menu: pictures of every page
  expect(pages()).toHaveLength(4)
  expect(part.at.querySelector('button')).toBeNull()
  await part.leave()
})

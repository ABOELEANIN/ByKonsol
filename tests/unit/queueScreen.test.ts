// @vitest-environment jsdom
// The department portals: whose steps are shown, which portal opens, and a person chosen while the first answer is on its way.
import { beforeEach, expect, it, vi } from 'vitest'
import { fakeDb, type Call } from './support/fakeDb'
import { screenOf } from './support/hook'

const { flash, client } = vi.hoisted(() => ({ flash: vi.fn(), client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { useQueue, type QueueMe } from '@/features/work/components/useQueue'

const step = (id: string, department: string | null, more = {}) => ({
  shipment_step_id: id,
  status: 'IN_PROGRESS',
  step_name: `Step ${id}`,
  process_name: 'Import',
  shipment_reference: `SHP-${id}`,
  customer_company_id: 'org-1',
  customer_company: 'Delta Mills',
  department_id: department,
  department_name: department && `Department ${department}`,
  record_count: '2',
  ...more,
})
const HOME = {
  'rpc.fn_queue': [step('1', 'A'), step('2', 'B', { status: 'COMPLETED' }), step('3', null)],
  users: { tenant_id: 'org-1', portal_role: 'stakeholder_user' },
  user_departments: [{ department_id: 'A', departments: { id: 'A', name: 'Customs' } }],
  departments: [{ id: 'Z', name: 'Finance' }],
}
beforeEach(() => {
  vi.clearAllMocks()
  window.history.replaceState(null, '', '/portal')
})
async function screen(given: Record<string, unknown> = {}, me: Partial<QueueMe> = {}) {
  const fake = fakeDb({ ...HOME, ...given })
  client.db = fake.db
  const person: QueueMe = {
    id: 'me',
    portal_role: 'stakeholder_user',
    organization_name: 'Delta Mills',
    isPlatformAdmin: false,
    ...me,
  }
  return { ...(await screenOf(() => useQueue(person, flash))), ...fake }
}

it('shows the own departments and those that work arrives from; steps of no department are "Assigned to me"', async () => {
  const { now } = await screen()
  expect(now.is.depts.map(d => d.name)).toEqual(['Assigned to me', 'Customs', 'Department B'])
  expect([now.is.tab, now.is.rows[0].record_count]).toEqual(['all', 2])
  expect(now.is.figures).toMatchObject({ open: 2, inProgress: 2 })
})

it('opens the portal in the address, and writes the chosen one there', async () => {
  window.history.replaceState(null, '', '/portal?d=B')
  const { now, does } = await screen()
  expect(now.is.tab).toBe('B')
  await does(m => m.setCompany('org-1'))
  await does(m => m.pick('A'))
  expect([now.is.tab, now.is.company, window.location.search]).toEqual(['A', '', '?d=A'])
  expect(now.is.inTab.map(r => r.shipment_step_id)).toEqual(['1'])
})

it('filters by status and text', async () => {
  const { now, does } = await screen()
  const shown = () => now.is.groups.flatMap(g => g.items.map(r => r.shipment_step_id))
  expect(shown()).toEqual(['1', '3'])
  await does(m => m.setStatus('ALL'))
  await does(m => m.setQ('shp-2'))
  expect(shown()).toEqual(['2'])
  expect(now.is.companies).toEqual([['org-1', 'Delta Mills']])
})

it('who manages an organization gets every department of it', async () => {
  const { now } = await screen({ users: { tenant_id: 'org-1', portal_role: 'logistics_manager' } })
  expect(now.is.depts.map(d => d.name)).toContain('Finance')
})

it('steps that cannot be read are told', async () => {
  const { now } = await screen({ 'rpc.fn_queue': { error: { message: 'Not allowed' } } })
  expect(flash).toHaveBeenCalledWith('Not allowed', false)
  expect(now.is.loading).toBe(false)
})

it('a slow answer for one person does not replace the steps of the person chosen after', async () => {
  const people = [
    { id: 'p1', full_name: 'Mona', portal_role: 'logistics_manager', tenant_id: 'org-1' },
    { id: 'p2', full_name: 'Omar', portal_role: 'stakeholder_user', tenant_id: 'org-1' },
  ]
  const users = (c: Call) => (c.filters.some(f => f[0] === 'eq' && f[1] === 'id') ? HOME.users : people)
  let answerFirst = () => {}
  const queue = (c: Call) => {
    const who = (c.value as { p_user?: string }).p_user
    return [step(who ?? 'mine', 'A')]
  }
  const on = await screen(
    { users, 'rpc.fn_queue': queue, 'rpc.fn_companies': [{ id: 'org-1', name: 'Delta Mills' }] },
    { isPlatformAdmin: true, portal_role: 'super_admin' },
  )
  expect(on.now.is.people.map(p => [p.full_name, p.company])).toEqual([
    ['Mona', 'Delta Mills'],
    ['Omar', 'Delta Mills'],
  ])
  expect(on.now.is.showDepartment).toBe(false) // one department only, and an admin has its name in the title
  const db = on.db as unknown as { rpc: (name: string, args: { p_user?: string }) => unknown }
  const ask = db.rpc
  db.rpc = (name, args) =>
    args?.p_user === 'p1'
      ? new Promise(go => (answerFirst = () => go({ data: queue({ value: args } as Call), error: null })))
      : ask(name, args)
  await on.does(m => m.actAs('p1'))
  expect(on.now.is.showDepartment).toBe(true)
  await on.does(m => m.actAs('p2'))
  await on.does(() => answerFirst())
  expect(on.now.is.rows.map(r => r.shipment_step_id)).toEqual(['p2'])
})

it.each(['users', 'rpc.fn_companies'])('says so when the people to act as cannot be read (%s)', async on => {
  const people = [{ id: 'p1', full_name: 'Mona', portal_role: 'logistics_manager', tenant_id: 'org-1' }]
  const users = (c: Call) => (c.filters.some(f => f[0] === 'eq' && f[1] === 'id') ? HOME.users : people)
  const refused = { error: { message: 'Not allowed' } }
  const given =
    on === 'users' ? { users: (c: Call) => (users(c) === people ? refused : HOME.users) } : { users, [on]: refused }
  await screen(given, { isPlatformAdmin: true, portal_role: 'super_admin' })
  expect(flash).toHaveBeenCalledWith('Not allowed', false)
})

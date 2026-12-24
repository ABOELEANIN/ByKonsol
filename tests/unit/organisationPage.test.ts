// @vitest-environment jsdom
// The Organisation page as a whole: departments, functions and people, their windows, and changing to another organization.
import { act } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import OrganisationClient from '@/features/company/components/OrganisationClient'
import { fakeDb, type Call } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/organisation' }))

const dept = (id: string, name: string, more: object = {}) => ({
  ...{ id, name, is_active: true, display_order: 1, is_default: false, is_mandatory: false, ...more },
})
const fn = (id: string, name: string, department_id: string | null, more: object = {}) => ({
  ...{ id, name, department_id, module_code: null, is_active: true, display_order: 1, people: 0, steps: 0 },
  ...{ mailbox: null, ...more },
})
const person = (id: string, full_name: string, more: object = {}) => ({
  ...{ id, full_name, username: full_name.replace(' ', '.'), email: `${id}@example.com`, nationality: 'EG' },
  ...{ phone: null, portal_role: 'stakeholder_user', department_id: null, manager_id: null, function_ids: [] },
  ...{ is_active: true, is_protected: false, removed_at: null, ...more },
})
const TREE = {
  departments: [
    dept('d1', 'Logistics', { is_default: true, is_mandatory: true }),
    dept('d2', 'Finance', { is_default: true }),
    dept('d3', 'Old desk', { is_active: false }),
  ],
  functions: [
    fn('f1', 'Foreign Outbound', 'd1', { module_code: 'FOU', steps: 2 }),
    fn('f2', 'Payments', 'd2', {
      mailbox: { email: 'pay@example.com', provider: 'gmail', status: 'ok', active: true },
    }),
    fn('f3', 'Archive', null, { is_active: false }),
  ],
}
const PEOPLE = [
  person('u1', 'Mona Adel', { function_ids: ['f1'], manager_id: 'u2' }),
  person('u2', 'Omar Said'),
  person('u3', 'Lina Nour'),
  person('u4', 'Gone Person', { removed_at: '2026-12-01', is_active: false }),
]

/** What a manager types for somebody else */
const TYPED = 'invented words'

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb({
    'rpc.fn_org_tree': TREE,
    'rpc.assignment_counts': ({ value }: Call) =>
      (value as { p_id: string }).p_id === 'd2' ? [{ active_assignments: 1, open_work: 4 }] : [],
    'rpc.fn_department_assignments': ({ value }: Call) =>
      (value as { p_department: string }).p_department === 'd2'
        ? [{ assignment_id: 'a1', step_name: 'Pay', process_name: 'FIN', customer_company: 'Bakery' }]
        : [],
    'rpc.fn_people_ids': [],
    users: PEOPLE,
    user_departments: [
      { user_id: 'u1', department_id: 'd1' },
      { user_id: 'u2', department_id: 'd2' },
    ],
  })
  backend.is = server.db
  localStorage.clear()
})
const US = { myCompanyId: 'o1', myCompanyName: 'Firm', isPlatformAdmin: false, viewerId: 'boss' }
const MANAGER = { ...US, viewerRole: 'logistics_manager' as const }
const SUPER = { ...US, isPlatformAdmin: true, isSuperAdmin: true, viewerRole: 'super_admin' as const }

type Part = Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
/** The card of a department */
const boxed = (part: Part, id: string) => {
  const { name } = TREE.departments.find(d => d.id === id)!
  return part.at.querySelector(`[aria-label$=" ${name}"]`)!.parentElement!.parentElement!
}
/** Presses the button of this name inside one part of the page */
const pressIn = async (at: Element, name: string, nth = 0) => {
  const found = [...at.querySelectorAll<HTMLButtonElement>('button')].filter(b => b.textContent?.trim() === name)
  await act(async () => found[nth].click())
}
const last = (fnName: string) => server.last(`rpc.${fnName}`, 'call')

it('organisation: departments with their functions and people; what is mandatory cannot be changed', async () => {
  const part = await partOf(OrganisationClient, MANAGER)
  expect(part.text()).toContain('3 DEPARTMENTS · 3 FUNCTIONS · 3 ')
  await part.press('EXPAND ALL')
  const logistics = boxed(part, 'd1')
  expect(logistics.textContent).toContain('MANDATORY')
  expect(logistics.textContent).toContain('Cannot be renamed, switched off or deleted')
  expect(logistics.textContent).toContain('Mona Adel')
  expect(boxed(part, 'd2').textContent).toContain('In this department, no function here')
  expect(boxed(part, 'd2').textContent).toContain('Pay · FIN · Bakery')
  expect(boxed(part, 'd3').textContent).toContain('SWITCHED OFF')
  expect(part.text()).toContain('No department, no function')
  await pressIn(logistics, '↓')
  expect(last('fn_org_reorder')).toEqual({ p_company: 'o1', p_kind: 'department', p_ids: ['d2', 'd1', 'd3'] })
  await pressIn(logistics, 'TAKE OUT')
  expect(last('fn_user_set_functions')).toEqual({ p_user: 'u1', p_functions: [] })
  await part.press('SHOW REMOVED (1)')
  await part.unfold()
  expect(part.text()).toContain('Gone Person')
  await part.press('COLLAPSE ALL')
  expect(boxed(part, 'd1').textContent).not.toContain('Mona Adel')
  await part.leave()
})

it('organisation: departments and functions are added, renamed, switched and deleted; a refusal keeps the window', async () => {
  const part = await partOf(OrganisationClient, SUPER)
  await part.press('+ DEPARTMENT')
  expect(part.button('SAVE')?.disabled).toBe(true)
  await part.type(' Customs ', 'input[maxlength="80"]')
  server.answers['departments.insert'] = { error: { message: 'x', code: '23505' } }
  await part.press('SAVE')
  expect(part.text()).toContain('There is already a department called "Customs"')
  server.answers['departments.insert'] = [{ id: 'd9' }]
  await part.press('SAVE')
  expect(server.last('departments', 'insert')).toMatchObject({ organization_id: 'o1', name: 'Customs' })
  expect(part.button('SAVE')).toBeUndefined()
  await part.press('EXPAND ALL')
  server.answers['departments.update'] = [{ id: 'd3' }]
  await pressIn(boxed(part, 'd3'), 'SWITCH ON')
  expect(server.last('departments', 'update')).toMatchObject({ is_active: true })
  await pressIn(boxed(part, 'd3'), 'DELETE')
  server.answers['departments.delete'] = [{ id: 'd3' }]
  await pressIn(part.at.querySelector('[role=dialog]')!, 'DELETE')
  expect(part.text()).toContain('Department deleted')
  await pressIn(boxed(part, 'd2'), 'DELETE', 1) // the function comes after its department
  expect(part.text()).toContain('Its shared mailbox pay@example.com is disconnected')
  await pressIn(part.at.querySelector('[role=dialog]')!, 'DELETE')
  expect(last('fn_function_delete')).toEqual({ p_id: 'f2' })
  await pressIn(boxed(part, 'd2'), 'DELETE')
  expect(part.text()).toContain('1 active step assignment(s) and 4 open step(s)')
  await part.press('OVERRIDE AND DELETE')
  expect(last('fn_force_delete')).toEqual({ p_kind: 'department', p_id: 'd2' })
  server.answers['rpc.fn_org_restore_defaults'] = { departments_added: 1, functions_added: 2 }
  await part.press('RESTORE DEFAULTS')
  expect(part.text()).toContain('Added 1 department and 2 functions')
  await part.leave()
})

it('organisation: a function is edited and switched, and gets a person', async () => {
  const part = await partOf(OrganisationClient, MANAGER)
  await part.press('EXPAND ALL')
  const logistics = boxed(part, 'd1')
  await pressIn(logistics, 'EDIT')
  await part.type('fx', '[role=dialog] input[maxlength="16"]')
  await part.press('Active')
  await part.press('SAVE')
  const saved = { p_company: 'o1', p_id: 'f1', p_name: 'Foreign Outbound', p_department: 'd1' }
  expect(last('fn_org_function_save')).toEqual({ ...saved, p_module_code: 'FX', p_is_active: false })
  await pressIn(boxed(part, 'd1'), 'OFF')
  expect(last('fn_org_function_save')).toEqual({ ...saved, p_module_code: 'FOU', p_is_active: false })
  const add = [...boxed(part, 'd1').querySelectorAll('select')].find(s => s.textContent?.includes('+ add a person'))!
  add.id = 'add'
  await part.type('u3', '#add')
  expect(last('fn_user_department_add')).toEqual({ p_user: 'u3', p_department: 'd1' })
  expect(last('fn_user_set_functions')).toEqual({ p_user: 'u3', p_functions: ['f1'] })
  await part.leave()
})

it('organisation: a person is added, changed and removed in their windows', async () => {
  const sent = vi.fn()
  vi.stubGlobal('fetch', async (_: string, init: { method: string; body: string }) => {
    sent(init.method, JSON.parse(init.body))
    return { ok: true, json: async () => ({ username: 'New.One' }) }
  })
  const part = await partOf(OrganisationClient, SUPER)
  await part.press('+ PERSON')
  expect(part.text()).not.toContain('ALREADY HAS A LOGISTICS MANAGER')
  expect(part.button('CREATE')?.disabled).toBe(true)
  const type = (value: string, n: number) => {
    const box = [...part.at.querySelectorAll('[role=dialog] input:not([type=checkbox])')][n]
    box.id = `box${n}`
    return part.type(value, `#box${n}`)
  }
  await type('New One', 0)
  await type('New.One', 3)
  await type(TYPED, 4)
  await part.press('CREATE')
  expect(sent.mock.lastCall).toEqual([
    'POST',
    expect.objectContaining({ organization_id: 'o1', full_name: 'New One', id_country: 'EG', id_type: 'NID' }),
  ])
  expect(part.text()).toContain('Login created — New.One must set a new password')
  await part.press('EXPAND ALL')
  await part.unfold()
  await pressIn(boxed(part, 'd2'), 'EDIT', 1)
  expect(part.text()).toContain('A NEW USERNAME TAKES EFFECT AT THEIR NEXT SIGN-IN')
  await type('Omar Saad', 0)
  await part.press('SAVE')
  expect(last('fn_user_update')).toMatchObject({ p_user: 'u2', p_full_name: 'Omar Saad', p_departments: ['d2'] })
  await pressIn(boxed(part, 'd2'), 'REMOVE')
  expect(part.text()).toContain('Omar Said will no longer be able to sign in')
  await pressIn(part.at.querySelector('[role=dialog]')!, 'REMOVE')
  expect(last('fn_user_remove')).toEqual({ p_user: 'u2' })
  vi.unstubAllGlobals()
  await part.leave()
})

it('organisation: the login of an invited person is created in its window', async () => {
  const sent = vi.fn()
  vi.stubGlobal('fetch', async (_: string, init: { body: string }) => {
    sent(JSON.parse(init.body))
    return { ok: false, json: async () => ({ error: 'This username is taken' }) }
  })
  server.answers.portal_invites = [
    { id: 'i1', full_name: 'Guest One', username: null, portal_role: 'stakeholder_user' },
  ]
  const part = await partOf(OrganisationClient, MANAGER)
  await part.unfold()
  await part.press('CREATE LOGIN')
  await part.type('Guest.One', '[role=dialog] input')
  await part.type(TYPED, '[role=dialog] input[autocomplete="new-password"]')
  await pressIn(part.at.querySelector('[role=dialog]')!, 'CREATE LOGIN')
  expect(sent).toHaveBeenLastCalledWith({ invite_id: 'i1', username: 'Guest.One', password: TYPED })
  expect(part.text()).toContain('This username is taken')
  expect(part.at.querySelector('[role=dialog]')).not.toBeNull()
  vi.unstubAllGlobals()
  await part.leave()
})

it('organisation: the people of the organization before never stand under the name of the next one', async () => {
  const org = (id: string, more: object = {}) => ({ id, name: `Firm ${id}`, company_type: 'customer', ...more })
  server.answers['rpc.fn_companies'] = [org('o0', { is_platform: true }), org('o1'), org('o2')]
  const part = await partOf(OrganisationClient, SUPER)
  await part.press('EXPAND ALL')
  expect(part.text()).toContain('Mona Adel')
  let arrive = (_: unknown) => {}
  const slow = new Promise(done => (arrive = done))
  const from = server.db.from
  // the departments of the second organization are there before its people
  server.db.from = ((table: string) => {
    if (table !== 'users') return from(table)
    const query: object = new Proxy({}, { get: (_, name) => (name === 'then' ? slow.then.bind(slow) : () => query) })
    return query
  }) as typeof from
  server.answers['rpc.fn_org_tree'] = { departments: [dept('x1', 'Workshop')], functions: [] }
  server.answers.user_departments = []
  await part.type('o2', 'select')
  expect(part.text()).not.toContain('Mona Adel')
  expect(part.text()).not.toContain('Workshop')
  await act(async () => arrive({ data: [person('y1', 'Nada Fahmy')], error: null }))
  expect(part.text()).toContain('Workshop')
  await part.press('EXPAND ALL')
  await part.unfold()
  expect(part.text()).toContain('Nada Fahmy')
  expect(part.text()).not.toContain('Mona Adel')
  await part.leave()
})

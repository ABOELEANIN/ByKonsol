// @vitest-environment jsdom
// STEP ASSIGNMENT: which department or function does each step of a process.
import { afterEach, expect, it, vi } from 'vitest'
import AssignmentsClient from '@/features/flows/components/AssignmentsClient'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
const open = async (given: object = {}) => {
  server = fakeDb({
    templates: [
      { id: 't0', name: 'Export', tenant_id: 'c2', modules: null },
      { id: 't1', name: 'Import', tenant_id: 'c1', modules: { code: 'FIN' } },
    ],
    phases: [
      {
        ...{ id: 'p1', name: 'Customs', position: 1 },
        steps: [
          { id: 's2', name: 'Release', position: 2, is_external: true },
          { id: 's1', name: 'Declare', position: 1, is_external: false },
        ],
      },
      { id: 'p2', name: 'Later', position: 2, steps: [] },
    ],
    'rpc.fn_my_partner_companies_j': [{ organization_id: 'c9' }],
    ...{ organizations: [{ id: 'c1', name: 'Home' }], companies: [{ id: 'c1', name: 'Home' }] },
    departments: [
      { id: 'd9', name: 'Broker', organization_id: 'c9' },
      { id: 'd1', name: 'Logistics', organization_id: 'c1' },
    ],
    functions: [{ id: 'f1', name: 'Inbound', organization_id: 'c1' }],
    user_departments: [{ department_id: 'd1', users: { function_ids: ['f1'], removed_at: null } }],
    step_assignments: [{ id: 'a1', step_id: 's1', department_id: 'd1', function_id: 'f1' }],
    ...given,
  })
  backend.is = server.db
  page = await partOf(AssignmentsClient, { myCompanyId: 'c1', isPlatformAdmin: true })
  await page.unfold()
}
afterEach(() => page.leave())

it('opens the own process with its steps in order, and says what nobody does', async () => {
  await open()
  expect(page.text()).toContain('1 OF 2 STEPS ROUTED · 1 LINKED EXTERNAL ORGANIZATION')
  expect(page.text()).toContain('Logistics › Inbound')
  expect(page.text()).toContain('UNASSIGNED')
  expect(page.text()).toContain('NO STEPS')
  expect(page.text().indexOf('Declare')).toBeLessThan(page.text().indexOf('Release'))
})

it('gives a step to a function, and offers no choice twice', async () => {
  await open()
  const [, first, second] = page.at.querySelectorAll('select')
  const values = (s?: Element) => [...(s?.querySelectorAll('option') || [])].map(o => o.getAttribute('value'))
  expect(values(first)).not.toContain('d1|f1')
  expect(values(second)).toContain('d1|f1')
  second?.setAttribute('data-second', '')
  server.answers['rpc.fn_assign_step'] = NO
  await page.type('d1|f1', '[data-second]')
  expect(page.text()).toContain('Not allowed')
  server.answers['rpc.fn_assign_step'] = null
  await page.type('d1|f1', '[data-second]')
  expect(server.last('rpc.fn_assign_step', 'call')).toEqual({ p_step: 's2', p_department: 'd1', p_function: 'f1' })
  expect(page.text()).toContain('Step assigned')
  await page.press('Clear assignment')
  expect(server.last('rpc.fn_unassign_step', 'call')).toEqual({ p_assignment: 'a1' })
})

it('assignments that could not be read are not called unassigned', async () => {
  await open({ step_assignments: NO })
  expect(page.at.querySelector('[role=alert]')?.textContent).toContain('Not allowed')
  expect(page.text()).not.toContain('UNASSIGNED')
  server.answers.step_assignments = []
  await page.press('REFRESH')
  expect(page.text()).toContain('0 OF 2 STEPS ROUTED')
})

it('says what to do first without departments or without a process', async () => {
  await open({ departments: [], step_assignments: [] })
  expect(page.text()).toContain('NO DEPARTMENTS AVAILABLE')
  await page.leave()
  await open({ templates: [] })
  expect(page.text()).toContain('NO PROCESSES YET')
  await page.leave()
  await open({ templates: NO })
  expect(page.text()).not.toContain('NO PROCESSES YET')
  server.answers.templates = []
  await page.press('TRY AGAIN')
  expect(page.text()).toContain('NO PROCESSES YET')
})

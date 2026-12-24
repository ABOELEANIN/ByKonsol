// @vitest-environment jsdom
// The people of an organization: what a manager changes there, and what is said when the database did not do it.
import { beforeEach, expect, it, vi } from 'vitest'
import type { Db } from '@/infra/supabase/types'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { usePeopleAdmin } from '@/features/company/components/usePeopleAdmin'
import { GONE } from '@/shared/lib/changed'

const flash = vi.fn()
const MONA = {
  id: 'u1',
  full_name: 'Mona Adel',
  is_active: true,
  function_ids: ['f1'],
  portal_role: 'stakeholder_user',
}
const HOME = {
  'rpc.fn_company_people': [MONA],
  users: [MONA],
  user_departments: [{ user_id: 'u1', department_id: 'd1' }],
}
beforeEach(() => vi.clearAllMocks())
async function screen(given: Record<string, unknown> = {}) {
  const fake = fakeDb({ ...HOME, ...given })
  const onChanged = vi.fn()
  const viewer = { id: 'boss', role: 'logistics_manager' }
  const props = { companyId: 'org-1', viewer, internal: true, depts: [], fns: [], flash, onChanged }
  const on = await screenOf(() =>
    usePeopleAdmin({ ...props, supabase: fake.db as unknown as Db } as unknown as Parameters<typeof usePeopleAdmin>[0]),
  )
  await on.does(m => m.load()) // the screen starts the reading
  const asked = (fn: string) => fake.calls.filter(c => c.on === `rpc.${fn}`).map(c => c.value)
  return { ...on, ...fake, asked, onChanged }
}
type Who = Parameters<ReturnType<typeof usePeopleAdmin>['toggleActive']>[0]
const mona = MONA as unknown as Who

it('a person is "deactivated" only when the database did it: who may only look is told', async () => {
  const on = await screen({ 'users.update': [] })
  await on.does(m => m.toggleActive(mona))
  expect([flash.mock.calls, on.onChanged.mock.calls.length]).toEqual([[[GONE, false]], 0])
  on.answers['users.update'] = [{ id: 'u1' }]
  await on.does(m => m.toggleActive(mona))
  expect(on.last('users', 'update')).toEqual({ is_active: false })
  expect(flash).toHaveBeenLastCalledWith('User deactivated')
  await on.does(m => m.toggleActive({ ...mona, is_active: false }))
  expect(flash).toHaveBeenLastCalledWith('User reactivated')
  expect(on.onChanged).toHaveBeenCalledTimes(2)
})

it('a function of another department brings its department with it, once', async () => {
  const on = await screen()
  await on.does(m => m.addToFunction(mona, 'f2', 'd2'))
  expect(on.asked('fn_user_department_add')).toEqual([{ p_user: 'u1', p_department: 'd2' }])
  expect(on.asked('fn_user_set_functions')).toEqual([{ p_user: 'u1', p_functions: ['f1', 'f2'] }])
  expect(flash).toHaveBeenLastCalledWith('Mona Adel added')
  await on.does(m => m.addToFunction(mona, 'f3', 'd1')) // in that department already
  expect(on.asked('fn_user_department_add')).toHaveLength(1)
})

it('no function is given when the department was refused', async () => {
  const on = await screen({ 'rpc.fn_user_department_add': { error: { message: 'Not allowed' } } })
  await on.does(m => m.addToFunction(mona, 'f2', 'd2'))
  expect([flash.mock.lastCall, on.asked('fn_user_set_functions')]).toEqual([['Not allowed', false], []])
})

it('people that cannot be read are not an empty organization', async () => {
  const on = await screen({ user_departments: { error: { message: 'Not allowed' } } })
  expect(on.now.is).toMatchObject({ why: 'Not allowed', people: [] })
  on.answers.user_departments = HOME.user_departments
  await on.does(m => m.load())
  expect(on.now.is).toMatchObject({ why: '', loading: false, userDepts: { u1: ['d1'] } })
})

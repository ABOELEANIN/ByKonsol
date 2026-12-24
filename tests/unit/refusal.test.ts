// @vitest-environment jsdom
// The database refuses a row that is gone, or not this person's to change, without an error. No screen may call that "deleted".
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '@/infra/supabase/types'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'

const { flash, client } = vi.hoisted(() => ({ flash: vi.fn(), client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/infra/i18n/client', async original => ({
  ...(await original<object>()),
  useT: () => (text: string) => text,
}))
import { useToolDraft } from '@/features/admin/components/tools/useToolDraft'
import { useTools } from '@/features/admin/components/tools/useTools'
import { useOrgEdits } from '@/features/company/components/useOrgEdits'
import { useTableDesign } from '@/features/master-data/hooks/useTableDesign'
import { deleteContact, updateContact } from '@/features/partners/data/tables'
import { usePartner } from '@/features/partners/components/usePartner'
import { GONE } from '@/shared/lib/changed'
import { refusal } from '@/shared/ui/refusal'

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal(
    'confirm',
    vi.fn(() => true),
  )
})
afterEach(() => vi.unstubAllGlobals())
async function screen<T>(hook: (db: Db) => T, given: Record<string, unknown>) {
  const fake = fakeDb(given)
  client.db = fake.db
  return { ...(await screenOf(() => hook(fake.db as unknown as Db))), ...fake }
}

it.each([
  [{ error: null, data: [{ id: 1 }] }, ''],
  [{ error: null, data: null }, ''],
  [{ error: null, data: [] }, GONE],
  [{ error: { message: 'DELETE_BLOCKED: 3 steps use it' }, data: null }, 'Blocked: 3 steps use it'],
])('%j: "%s"', (answer, said) => expect(refusal(answer)).toBe(said))

describe('a tool of the assistant', () => {
  const TOOL = { id: 't1', code: 'RATE', name: 'Compare rates', status: 'ACTIVE' }
  type Tool = Parameters<ReturnType<typeof useTools>['remove']>[0]

  it('is deleted or switched off only when the database did it', async () => {
    const on = await screen(() => useTools(flash), {
      system_tools: [TOOL],
      'system_tools.delete': [],
      'system_tools.update': [],
    })
    await on.does(m => m.remove(TOOL as Tool))
    expect(flash.mock.calls).toEqual([[GONE, false]])
    await on.does(m => m.switchTo(TOOL as Tool, 'OFF' as Tool['status']))
    expect(flash).toHaveBeenCalledTimes(2)
    on.answers['system_tools.delete'] = [{ id: 't1' }]
    await on.does(m => m.remove(TOOL as Tool))
    expect(flash).toHaveBeenLastCalledWith('Tool deleted')
  })
})

describe('a department', () => {
  const DEPT = { id: 'd1', name: 'Customs', is_active: true }
  const reload = vi.fn()
  const loadOrg = vi.fn()
  const edits = (given: Record<string, unknown>) =>
    screen(
      supabase =>
        useOrgEdits({ supabase, companyId: 'org-1', depts: [], flash, loadOrg, reload } as unknown as Parameters<
          typeof useOrgEdits
        >[0]),
      given,
    )
  type Dept = Parameters<ReturnType<typeof useOrgEdits>['removeDept']>[0]

  it('that is gone is not "deleted", "renamed" or switched off', async () => {
    const on = await edits({ 'departments.update': [], 'departments.delete': [] })
    await on.does(m => m.removeDept(DEPT as Dept, false))
    await on.does(m => m.toggleDept(DEPT as Dept))
    await on.does(m => m.setDeptForm({ id: 'd1', name: 'Clearance' }))
    await on.does(m => m.saveDept())
    expect(flash.mock.calls).toEqual([
      [GONE, false],
      [GONE, false],
      [GONE, false],
    ])
    expect(on.now.is.deptForm).toEqual({ id: 'd1', name: 'Clearance' }) // what was typed stays
    expect([reload, loadOrg].map(f => f.mock.calls.length)).toEqual([0, 0])
  })

  it('is renamed, and a name that is taken is told in words', async () => {
    const on = await edits({ 'departments.update': { error: { message: 'duplicate key', code: '23505' } } })
    await on.does(m => m.setDeptForm({ id: 'd1', name: ' Clearance ' }))
    await on.does(m => m.saveDept())
    expect(flash).toHaveBeenLastCalledWith('There is already a department called "Clearance"', false)
    on.answers['departments.update'] = [{ id: 'd1' }]
    await on.does(m => m.saveDept())
    expect(flash).toHaveBeenLastCalledWith('Department renamed')
    expect([on.now.is.deptForm, reload.mock.calls.length]).toEqual([null, 1])
  })
})

it('a Master Data table that was not deleted stays open', async () => {
  const onSaved = vi.fn()
  const initial = { id: 't1', code: 'AAA', title: 'Areas', cols: [], key_cols: [] }
  const on = await screen(
    supabase =>
      useTableDesign({ initial, supabase, flash, onSaved } as unknown as Parameters<typeof useTableDesign>[0]),
    { 'mdx_tables.delete': [] },
  )
  await on.does(m => m.remove())
  expect([flash.mock.lastCall, onSaved.mock.calls.length, on.now.is.busy]).toEqual([[GONE, false], 0, false])
  on.answers['mdx_tables.delete'] = [{ id: 't1' }]
  await on.does(m => m.remove())
  expect(onSaved).toHaveBeenCalledWith(null)
})

it('a tool that was deleted meanwhile is not saved, and the drawer keeps the draft', async () => {
  const onSaved = vi.fn()
  const draft = { id: 't1', code: 'RATE', name: 'Compare rates', fields: [], module: 'LOU', status: 'ACTIVE' }
  const on = await screen(() => useToolDraft(draft as Parameters<typeof useToolDraft>[0], onSaved, flash), {
    'system_tools.update': [],
  })
  await on.does(m => m.save())
  expect([on.last('system_tools', 'update') !== undefined, flash.mock.lastCall]).toEqual([true, [GONE, false]])
  on.answers['system_tools.update'] = { error: { message: 'duplicate key', code: '23505' } }
  await on.does(m => m.save())
  expect(flash).toHaveBeenLastCalledWith('Another tool already has this code', false)
  expect(onSaved).not.toHaveBeenCalled()
})

it('a contact of an external organization is "saved" only when a row changed', async () => {
  const detail = { org: { name: 'Nile Foods' }, relationship: { partner_code: 'N1', is_active: true }, contacts: [] }
  const onChanged = vi.fn()
  const names = { cname: String, roleLabel: String, roleTypes: [] }
  const on = await screen(
    () =>
      usePartner({ id: 'p1', onClose: vi.fn(), onChanged, flash, ...names } as unknown as Parameters<
        typeof usePartner
      >[0]),
    { 'rpc.fn_pv2_detail': detail, 'partner_contacts.delete': [], 'partner_contacts.update': [{ id: 'c1' }] },
  )
  const db = client.db as Db
  expect(await on.does(m => m?.run(() => deleteContact(db, 'c1')))).toBe(false)
  expect([flash.mock.lastCall, onChanged.mock.calls.length]).toEqual([[GONE, false], 0])
  expect(await on.does(m => m?.run(() => updateContact(db, 'c1', { full_name: 'Mona' })))).toBe(true)
  expect([flash.mock.lastCall, onChanged.mock.calls.length]).toEqual([['Saved'], 1])
})

// @vitest-environment jsdom
// API integrations, the menu editor and departments: a refusal is told and leaves what was shown.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Db } from '@/infra/supabase/types'
import { fakeDb, type Call } from './support/fakeDb'
import { screenOf } from './support/hook'

const { flash, client } = vi.hoisted(() => ({ flash: vi.fn(), client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/infra/i18n/client', async original => ({
  ...(await original<object>()),
  useT: () => (text: string) => text,
}))
vi.mock('@/shared/ui/kit', async original => ({
  ...(await original<object>()),
  useToast: () => ({ flash, node: null }),
}))
import { useIntegrations } from '@/features/admin/components/integrations/useIntegrations'
import { useOrgEdits } from '@/features/company/components/useOrgEdits'
import { useMenuEditor } from '@/features/navigation/hooks/useMenuEditor'

const NO = { error: { message: 'Not allowed' } }
const said = () => flash.mock.lastCall
const confirmed = vi.fn(() => true)
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('confirm', confirmed)
})
afterEach(() => vi.unstubAllGlobals())
async function screen<T>(hook: (db: Db) => T, given: Record<string, unknown> = {}) {
  const fake = fakeDb(given)
  client.db = fake.db
  const db = fake.db as unknown as Db
  const asked = (on: string) => fake.calls.filter(c => c.on === `rpc.${on}`).map(c => c.value)
  return { ...(await screenOf(() => hook(db))), asked, answers: fake.answers }
}

describe('API integrations', () => {
  const SEA = {
    code: 'SEA',
    provider_name: 'Sea data',
    category: 'VESSEL',
    commercial_use_allowed: 'NO',
    license: null,
  }
  const HOME = { 'rpc.fn_intel_providers': [SEA], 'rpc.fn_intel_provider': SEA }
  const sent = (body: unknown, status = 200) => {
    const asked = vi.fn(async (_: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      return new Response(JSON.stringify(body), { status })
    })
    const bodies: unknown[] = []
    vi.stubGlobal('fetch', asked)
    return bodies
  }

  it('a list that cannot be read again stays as it was, and a slow answer does not replace a newer one', async () => {
    const slow = { list: (_: unknown[]) => {} }
    const { now, does, answers } = await screen(useIntegrations, HOME)
    expect(now.is.categories).toEqual(['VESSEL'])
    answers['rpc.fn_intel_providers'] = NO
    await does(h => h.setQ('x'))
    expect(said()).toEqual(['Not allowed', false])
    expect(now.is.providers).toHaveLength(1)
    answers['rpc.fn_intel_providers'] = (c: Call) => ((c.value as { p_q: string }).p_q === 'air' ? [] : [SEA])
    const ask = (client.db as { rpc: (name: string, args: { p_q?: string }) => unknown }).rpc
    Object.assign(client.db, {
      rpc: (name: string, args: { p_q?: string }) =>
        args?.p_q === 'ai' ? new Promise(r => (slow.list = data => r({ data, error: null }))) : ask(name, args),
    })
    await does(h => h.setQ('ai'))
    await does(h => h.setQ('air'))
    await does(() => slow.list([SEA, SEA]))
    expect(now.is.providers).toHaveLength(0)
  })

  it('a source whose licence does not allow it is switched on only after a yes', async () => {
    const bodies = sent({ ok: true })
    const { does } = await screen(useIntegrations, HOME)
    confirmed.mockReturnValueOnce(false)
    await does(h => h.setEnabled(SEA as never, true))
    expect(bodies).toEqual([])
    await does(h => h.setEnabled(SEA as never, true))
    expect(bodies).toEqual([{ action: 'enable', code: 'SEA', enabled: true, override: true }])
    expect(said()).toEqual(['Sea data switched on', true])
  })

  it('the refusal of the server and a lost connection are told', async () => {
    const { now, does, answers } = await screen(useIntegrations, HOME)
    sent({}, 503)
    await does(h => h.syncNow('weather'))
    expect(said()).toEqual(['Failed (503)', false])
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('no connection')))
    await does(h => h.setAll(true))
    expect(said()).toEqual(['no connection', false])
    expect(now.is.busy).toBe('')
    answers['rpc.fn_intel_provider'] = NO
    await does(h => h.openProvider('SEA'))
    expect(now.is.open).toBeNull()
  })

  it('a changed job is read again, also in the open source; the export has the search in it', async () => {
    const bodies = sent({ ok: true })
    const { now, does, asked } = await screen(useIntegrations, HOME)
    await does(h => h.openProvider('SEA'))
    await does(h => h.jobSet('weather', { is_enabled: true }))
    expect(bodies).toEqual([{ action: 'job', job_key: 'weather', is_enabled: true }])
    expect(asked('fn_intel_provider')).toHaveLength(2)
    expect(now.is.exportUrl('weather', 'csv')).toBe('/api/intel/export?what=weather&format=csv')
    await does(h => h.setTab('DATA'))
    await does(h => h.setDq('Port Said & Suez'))
    expect(now.is.exportUrl('weather', 'json')).toContain('&q=Port%20Said%20%26%20Suez')
  })
})

describe('the menu editor', () => {
  it('saves only named groups; a refusal keeps the changes', async () => {
    const { now, does, answers, asked } = await screen(() => useMenuEditor(flash), { 'rpc.fn_nav_menu_save': NO })
    const group = now.is.draft!.find(n => n.kind === 'group')!
    const named = (label: string) => () => [{ ...group, label } as never]
    await does(h => h.change(named(' ')))
    await does(h => h.save())
    expect(said()).toEqual(['Every group needs a name', false])
    await does(h => h.change(named('Daily work')))
    await does(h => h.save())
    expect(asked('fn_nav_menu_save')).toHaveLength(1)
    expect(said()).toEqual(['Not allowed', false])
    expect(now.is.dirty).toBe(true)
    answers['rpc.fn_nav_menu_save'] = null
    await does(h => h.save())
    expect(now.is.dirty).toBe(false)
  })

  it('goes back to the built-in menu, unless that is refused', async () => {
    const { does, answers } = await screen(() => useMenuEditor(flash), { 'rpc.fn_nav_menu_reset': NO })
    await does(h => h.reset())
    expect(said()).toEqual(['Not allowed', false])
    answers['rpc.fn_nav_menu_reset'] = null
    await does(h => h.reset())
    expect(said()?.[0]).toBe('Built-in menu restored for every user.')
  })
})

describe('departments and functions', () => {
  const loads = { loadOrg: vi.fn(), reload: vi.fn() }
  const edits = (given: Record<string, unknown> = {}) =>
    screen(supabase => useOrgEdits({ supabase, companyId: 'nile', depts: [], flash, ...loads }), given)

  it('a refused form stays open', async () => {
    const { now, does } = await edits({
      ...{ 'departments.insert': { error: { message: 'duplicate key', code: '23505' } } },
      ...{ 'rpc.fn_org_function_save': NO, 'rpc.fn_function_delete': NO },
    })
    await does(h => h.setDeptForm({ id: null, name: ' Import ' }))
    await does(h => h.saveDept())
    expect(said()).toEqual(['There is already a department called "Import"', false])
    expect(now.is.deptForm).not.toBeNull()
    await does(h => h.setFnForm({ id: null, name: 'Desk', department_id: 'd', module_code: '', is_active: true }))
    await does(h => h.saveFn())
    expect(now.is.fnForm).not.toBeNull()
    await does(h => h.setConfirm({ id: 'f', name: 'Desk', detail: '' }))
    await does(h => h.deleteFn())
    expect(now.is.confirm).not.toBeNull()
    expect(loads.reload).not.toHaveBeenCalled()
  })

  it('RESTORE says what was added', async () => {
    const { does, answers } = await edits({ 'rpc.fn_org_restore_defaults': NO })
    await does(h => h.restore())
    expect(said()).toEqual(['Not allowed', false])
    expect(loads.loadOrg).not.toHaveBeenCalled()
    answers['rpc.fn_org_restore_defaults'] = { departments_added: 1, functions_added: 3 }
    await does(h => h.restore())
    expect(said()?.[0]).toBe('Added 1 department and 3 functions')
    answers['rpc.fn_org_restore_defaults'] = {}
    await does(h => h.restore())
    expect(said()?.[0]).toBe('Nothing was missing')
  })
})

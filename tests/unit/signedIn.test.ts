// Who is signed in, and as whom they act: no answer is neither "signed out" nor "has other rights".
import { AuthRetryableFetchError, AuthSessionMissingError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getMe } from '@/infra/session/me'
import { getSignedIn } from '@/infra/session/user'
import { fakeDb } from './support/fakeDb'

const now = vi.hoisted(() => ({ db: {} as object, getUser: vi.fn() }))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.db }))
const world = (given: Record<string, unknown> = {}) => {
  const { db } = fakeDb(given)
  now.db = { ...db, auth: { getUser: now.getUser } }
}
const user = { data: { user: { id: 'u1' } }, error: null }
const silent = { data: { user: null }, error: new AuthRetryableFetchError('fetch failed', 0) }
const refused = { error: { message: 'no answer' } }
const person = (portal_role: string) => ({ id: 'u1', full_name: 'Test Person', tenant_id: 't1', portal_role })

beforeEach(() => {
  now.getUser.mockReset().mockResolvedValue(user)
  world()
})

describe('getSignedIn', () => {
  it('asks once more when the sign-in service gave no answer', async () => {
    now.getUser.mockResolvedValueOnce(silent)
    expect((await getSignedIn()).user).toEqual({ id: 'u1' })
  })
  it('does not call it signed out when there is still no answer', async () => {
    now.getUser.mockResolvedValue(silent)
    await expect(getSignedIn()).rejects.toThrow('fetch failed')
    expect(now.getUser).toHaveBeenCalledTimes(2)
  })
  it('says signed out when the service says so, without asking again', async () => {
    now.getUser.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() })
    expect((await getSignedIn()).user).toBeNull()
    expect(now.getUser).toHaveBeenCalledTimes(1)
  })
})

describe('getMe', () => {
  it('is empty for somebody without a profile, and a failure when the profile cannot be read', async () => {
    expect(await getMe()).toBeNull()
    world({ users: refused })
    await expect(getMe()).rejects.toThrow('no answer')
  })
  it('keeps the rights of an admin only with the second step', async () => {
    world({ users: person('super_admin'), 'rpc.fn_aal2_ok': true })
    expect(await getMe()).toMatchObject({ isSuperAdmin: true, canBuildProcesses: true })
    world({ users: person('super_admin'), 'rpc.fn_aal2_ok': false })
    expect(await getMe()).toMatchObject({ isSuperAdmin: false, isPlatformAdmin: false, canBuildProcesses: false })
  })
  it.each([
    'rpc.fn_aal2_ok',
    'rpc.fn_act_as_internal_me',
    'act_as_sessions',
    'act_as_manager_sessions',
    'rpc.fn_acting_portal_admin',
  ])('makes no page with other rights when %s gives no answer', async on => {
    world({ users: person('super_admin'), 'rpc.fn_aal2_ok': true, [on]: refused })
    await expect(getMe()).rejects.toThrow('no answer')
  })
  it('knows what the work roles of an internal user open, and is a failure without an answer', async () => {
    world({ users: person('stakeholder_user'), 'rpc.fn_my_work': { DUTY: 2 } })
    expect(await getMe()).toMatchObject({ work: { DUTY: 2 } })
    world({ users: person('stakeholder_user'), 'rpc.fn_my_work': refused })
    await expect(getMe()).rejects.toThrow('no answer')
  })
  it('acts as the external organization that was chosen', async () => {
    world({ users: person('logistics_manager'), act_as_sessions: { party_organization_id: 't2' } })
    expect(await getMe()).toMatchObject({ tenant_id: 't2', portal_role: 'stakeholder_admin', actingAsExternal: true })
  })
})

describe('getMe for somebody who acts as another', () => {
  it('is empty when nobody is signed in', async () => {
    now.getUser.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() })
    expect(await getMe()).toBeNull()
  })
  it('asks nothing about acting for a role that cannot', async () => {
    world({ users: person('internal_user'), 'rpc.fn_act_as_internal_me': { id: 'x', tenant_id: 't9' } })
    expect(await getMe()).toMatchObject({ tenant_id: 't1', portal_role: 'internal_user' })
  })
  it('an internal person: their name and department, and none of the own rights', async () => {
    const internal = { id: 'u2', tenant_id: 't2', portal_role: 'internal_user' }
    const full = { ...internal, full_name: 'Omar', username: 'omar', organization_name: 'Nile', department_id: 'd' }
    world({ users: person('super_admin'), 'rpc.fn_aal2_ok': true, 'rpc.fn_act_as_internal_me': full })
    expect(await getMe()).toMatchObject({
      ...{ full_name: 'Omar', username: 'omar', organization_name: 'Nile', department_id: 'd', tenant_id: 't2' },
      ...{ isSuperAdmin: false, isPlatformAdmin: false, canBuildProcesses: false, actingAsInternal: true },
    })
    world({ users: person('logistics_manager'), 'rpc.fn_act_as_internal_me': internal })
    expect(await getMe()).toMatchObject({ full_name: 'Test Person', organization_name: '', department_id: null })
  })
  it('a Super Admin as Portal Admin: still an admin in the own organization, no longer the Super Admin', async () => {
    const answers = { 'rpc.fn_aal2_ok': true, 'rpc.fn_acting_portal_admin': true }
    world({ users: person('super_admin'), ...answers })
    const mine = { full_name: 'Test Person', tenant_id: 't1', isPlatformAdmin: true, canBuildProcesses: true }
    const asAdmin = { portal_role: 'portal_admin', isSuperAdmin: false, actingAsPortalAdmin: true }
    expect(await getMe()).toMatchObject({ ...mine, ...asAdmin })
    // without the second step it gives no rights, and nobody else is asked
    world({ users: person('super_admin'), ...answers, 'rpc.fn_aal2_ok': false })
    expect(await getMe()).toMatchObject({ isPlatformAdmin: false, isSuperAdmin: false })
    world({ users: person('portal_admin'), ...answers })
    expect((await getMe())?.actingAsPortalAdmin).toBeUndefined()
  })
  it('the manager of an organization, also when it has none yet', async () => {
    const acting = { act_as_manager_sessions: { customer_id: 't3' } }
    const mona = { full_name: 'Mona', username: 'mona' }
    const users = (c: { filters: unknown[][] }) =>
      c.filters.some(f => f.includes('logistics_manager')) ? mona : person('logistics_director')
    world({ users, ...acting, 'rpc.fn_companies': [{ id: 't3', name: 'Delta' }] })
    expect(await getMe()).toMatchObject({
      ...{ full_name: 'Mona', username: 'mona', organization_name: 'Delta', tenant_id: 't3' },
      ...{ portal_role: 'logistics_manager', isPlatformAdmin: false },
    })
    const none = (c: { filters: unknown[][] }) =>
      c.filters.some(f => f.includes('logistics_manager')) ? null : person('logistics_director')
    world({ users: none, ...acting })
    expect(await getMe()).toMatchObject({ full_name: 'Test Person', organization_name: '', tenant_id: 't3' })
  })
})

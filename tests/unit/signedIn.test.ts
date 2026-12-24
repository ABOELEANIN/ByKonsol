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
  it.each(['rpc.fn_aal2_ok', 'rpc.fn_act_as_internal_me', 'act_as_sessions', 'act_as_manager_sessions'])(
    'makes no page with other rights when %s gives no answer',
    async on => {
      world({ users: person('super_admin'), 'rpc.fn_aal2_ok': true, [on]: refused })
      await expect(getMe()).rejects.toThrow('no answer')
    },
  )
  it('acts as the external organization that was chosen', async () => {
    world({ users: person('logistics_manager'), act_as_sessions: { party_organization_id: 't2' } })
    expect(await getMe()).toMatchObject({ tenant_id: 't2', portal_role: 'stakeholder_admin', actingAsExternal: true })
  })
})

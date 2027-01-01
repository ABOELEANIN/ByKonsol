import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { fakeDb } from './support/fakeDb'

// Coming back from Google, LinkedIn or the page of the organization (src/app/auth/callback).
const now = vi.hoisted(() => ({ admin: {}, own: {} }))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.own }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.admin }))
const { GET } = await import('@/app/auth/callback/route')

const NO = { error: { message: 'Connection lost' } }
const AGAIN = 'Sign-in did not complete. Please try again.'
const rpc = vi.fn(async (_: string) => ({ data: null }))
const auth = {
  exchangeCodeForSession: vi.fn(),
  signOut: vi.fn(async () => ({})),
  verifyOtp: vi.fn(async (): Promise<unknown> => ({ error: null })),
}
let deleted: string[]
let link: unknown

/** The person who comes back, and what the database knows about them. */
function world(user: object, answers: Record<string, unknown> = {}) {
  auth.exchangeCodeForSession.mockResolvedValue({ data: { user: { id: 'u1', email: 'Mona@Nile.example', ...user } } })
  const db = fakeDb(answers).db
  const admin = {
    deleteUser: async (id: string) => void deleted.push(id),
    generateLink: async () => link,
  }
  now.admin = { ...db, auth: { admin } }
}
/** Where the person lands, and the message that the sign-in page shows. */
async function back(query: string) {
  const res = await GET(new NextRequest(`https://app.example/auth/callback?${query}`))
  const note = res.cookies.getAll()[0]?.value
  return [res.headers.get('location')!.replace('https://app.example', ''), ...(note ? [note] : [])]
}
beforeEach(() => {
  vi.clearAllMocks()
  now.own = { auth, rpc }
  deleted = []
  link = { data: { properties: { hashed_token: 'hash' } }, error: null }
})

describe('Google and LinkedIn', () => {
  it('a known person starts, a new one registers, a linked mailbox returns to the inbox', async () => {
    world({}, { users: { id: 'u1', is_active: true } })
    expect(await back('code=c')).toEqual(['/start'])
    expect(rpc).toHaveBeenCalledWith('fn_act_as_manager_stop')
    rpc.mockClear()
    expect(await back('code=c&link=1&provider=google')).toEqual(['/open?to=%2Finbox%3Flinked%3Dgoogle'])
    expect(rpc).not.toHaveBeenCalled()
    world({})
    expect(await back('code=c')).toEqual(['/onboarding'])
  })
  it('a login that is switched off, or that cannot be read, stays out', async () => {
    world({}, { users: { id: 'u1', is_active: false } })
    expect((await back('code=c'))[1]).toMatch(/switched off/)
    world({}, { users: NO })
    expect(await back('code=c')).toEqual(['/login', AGAIN])
    expect(auth.signOut).toHaveBeenCalledTimes(2)
  })
  it('says why it did not complete', async () => {
    expect(await back('')).toEqual(['/login', AGAIN])
    expect((await back('error=x&error_description=Signups+not+allowed'))[1]).toMatch(/^New registrations are not open/)
    expect((await back('error=access_denied'))[1]).toBe('Sign-in did not complete: access_denied')
    auth.exchangeCodeForSession.mockResolvedValue({ data: { user: null }, error: { message: 'expired' } })
    expect((await back('code=c'))[1]).toBe('Sign-in failed: expired')
  })
})

describe('the page of the organization', () => {
  const SSO = { is_sso_user: true }
  const KNOWN = { 'rpc.fn_auth_login_for_email': 'u2', users: { id: 'u2', is_active: true } }

  it('hands over to the ByKONSOL login with this email, and the passing account goes', async () => {
    world(SSO, KNOWN)
    expect(await back('code=c')).toEqual(['/start'])
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: 'magiclink', token_hash: 'hash' })
    expect(deleted).toEqual(['u1'])
  })
  it.each([
    [{}, /no MyLogistics account uses mona@nile\.example/],
    [{ 'rpc.fn_auth_login_for_email': NO }, AGAIN],
    [{ ...KNOWN, users: NO }, AGAIN],
    [{ ...KNOWN, users: { is_active: false } }, /switched off/],
  ])('nobody comes in with %j', async (answers, why) => {
    world({ app_metadata: { provider: 'sso:1' } }, answers)
    const [place, note] = await back('code=c')
    expect(place).toBe('/login')
    expect(note).toMatch(why)
    expect(auth.verifyOtp).not.toHaveBeenCalled()
    expect(deleted).toEqual(['u1'])
  })
  it('says when the hand-over failed', async () => {
    world(SSO, KNOWN)
    auth.verifyOtp.mockResolvedValueOnce({ error: { message: 'expired' } })
    expect((await back('code=c'))[1]).toBe('Organization sign-in could not be completed: expired')
    link = { data: null, error: null }
    expect((await back('code=c'))[1]).toBe('Organization sign-in could not be completed: no session')
  })
})

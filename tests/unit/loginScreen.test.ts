// @vitest-environment jsdom
// Signing in: what each of the three ways asks for, and what the person reads when it does not work.
import type { FormEvent } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { leaveLoginNote } from '@/infra/session/loginNote'
import { screenOf } from './support/hook'

type Answer = { data?: unknown; error?: { message: string } | null }
const { auth, router, name, openStart, rpc } = vi.hoisted(() => ({
  auth: {
    getUser: vi.fn(async (): Promise<unknown> => ({ data: { user: null } })),
    signInWithPassword: vi.fn(async (_: unknown): Promise<Answer> => ({ data: { user: {} }, error: null })),
    signInWithOAuth: vi.fn(async (_: unknown): Promise<Answer> => ({ error: null })),
    signInWithSSO: vi.fn(async (_: unknown): Promise<Answer> => ({ data: null, error: null })),
    signOut: vi.fn(async () => {}),
  },
  router: { push: vi.fn(), refresh: vi.fn() },
  name: vi.fn(async (): Promise<Answer> => ({ data: { full_name: 'Mona Adel' } })),
  openStart: vi.fn(async () => {}),
  rpc: vi.fn(async (_: string): Promise<Answer> => ({ data: null })),
}))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => ({ auth, rpc }) }))
vi.mock('@/infra/session/auth', async original => ({ ...(await original<object>()), fullNameById: name }))
vi.mock('@/infra/session/openStart', () => ({ openStart }))
import { useLogin } from '@/components/login/useLogin'

const sent = { preventDefault: vi.fn() } as object as FormEvent
beforeEach(() => void vi.clearAllMocks())

it('a refused password is told; a right one opens the start page', async () => {
  const { now, does } = await screenOf(useLogin)
  await does(h => h.setEmail('mona'))
  await does(h => h.setPassword('typed'))
  auth.signInWithPassword.mockResolvedValueOnce({ error: { message: 'Invalid login credentials' } })
  await does(h => h.signIn(sent))
  expect(now.is.error).toBe('Invalid login credentials')
  expect(now.is.loading).toBe(false)
  expect(openStart).not.toHaveBeenCalled()
  await does(h => h.signIn(sent))
  expect(now.is.error).toBe('')
  expect(auth.signInWithPassword.mock.lastCall?.[0]).toMatchObject({ email: 'mona@portal.bykonsol.com' })
  expect(openStart).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.objectContaining({ refresh: router.refresh }),
    false,
  )
  // a second step follows: that page asks for the full screen
  const user = { factors: [{ status: 'verified' }] }
  auth.signInWithPassword.mockResolvedValueOnce({ data: { user }, error: null })
  await does(h => h.signIn(sent))
  expect(openStart).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.objectContaining({ refresh: router.refresh }),
    true,
  )
})

it('a new sign-in ends ACT AS, also when that is refused, but not for the shared demo accounts', async () => {
  const { does } = await screenOf(useLogin)
  await does(h => h.signIn(sent))
  expect(rpc.mock.calls.flat().sort()).toEqual([
    'fn_act_as_admin_stop',
    'fn_act_as_internal_stop',
    'fn_act_as_manager_stop',
    'fn_act_as_stop',
  ])
  rpc.mockRejectedValueOnce(new Error('offline'))
  await does(h => h.signIn(sent))
  expect(openStart).toHaveBeenCalledTimes(2)
  rpc.mockClear()
  auth.signInWithPassword.mockResolvedValueOnce({ data: { user: { app_metadata: { demo: true } } }, error: null })
  await does(h => h.signIn(sent))
  expect(rpc).not.toHaveBeenCalled()
})

it('Google asks which account; a provider that is off is told', async () => {
  const { now, does } = await screenOf(useLogin)
  await does(h => h.social('google'))
  expect(auth.signInWithOAuth.mock.lastCall?.[0]).toMatchObject({
    options: { redirectTo: `${location.origin}/auth/callback`, queryParams: { prompt: 'select_account' } },
  })
  expect(now.is.socialBusy).toBe('google')
  auth.signInWithOAuth.mockResolvedValueOnce({ error: { message: 'Provider is not enabled' } })
  await does(h => h.social('linkedin_oidc'))
  expect(now.is.error).toBe('LinkedIn sign-in is not switched on yet.')
  expect(now.is.socialBusy).toBe('')
})

it('the page of the organization needs a work email and must exist', async () => {
  const { now, does } = await screenOf(useLogin)
  await does(h => h.setSsoOpen(true))
  await does(h => h.organizationSso(sent))
  expect(now.is.error).toMatch(/^Enter your work email/)
  expect(auth.signInWithSSO).not.toHaveBeenCalled()
  await does(h => h.setSsoEmail('mona@nile.example'))
  await does(h => h.organizationSso(sent))
  expect(now.is.error).toMatch(/not set up for nile\.example/)
  expect(now.is.ssoBusy).toBe(false)
  await does(h => h.closeSso())
  expect([now.is.ssoOpen, now.is.error]).toEqual([false, ''])
})

it('who is signed in may go on or change the account, and a message left for this page is shown once', async () => {
  history.replaceState(null, '', '/login')
  leaveLoginNote('Your session ended')
  sessionStorage.setItem('byk_role_tab', 'x')
  auth.getUser.mockResolvedValue({ data: { user: { id: 'u1', email: 'mona@portal.bykonsol.com' } } })
  const { now, does } = await screenOf(useLogin)
  expect(now.is.current).toEqual({ name: 'Mona Adel', login: 'mona' })
  expect(now.is.error).toBe('Your session ended')
  expect(document.cookie).toBe('')
  expect(sessionStorage.getItem('byk_role_tab')).toBeNull()
  await does(h => h.goOn())
  expect(openStart).toHaveBeenCalledTimes(1)
  auth.signOut.mockRejectedValueOnce(new Error('offline'))
  await does(h => h.useAnotherAccount())
  expect(now.is.current).toBeNull()
  expect(now.is.switching).toBe(false)
  expect(router.refresh).toHaveBeenCalled()
  name.mockResolvedValueOnce({ data: null })
  expect((await screenOf(useLogin)).now.is.current?.name).toBe('mona')
})

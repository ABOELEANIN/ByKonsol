// @vitest-environment jsdom
// The guard of a session: it registers the device, signs out when the server says so, and notices a script at work.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import SessionGuard from '@/features/access/components/SessionGuard'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'

const { signOut, client, note } = vi.hoisted(() => ({ signOut: vi.fn(), client: { db: {} as object }, note: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/infra/session/loginNote', () => ({ leaveLoginNote: note }))

let leave: (() => Promise<void>) | undefined
async function guarded(answers: Record<string, unknown>) {
  const fake = fakeDb({ 'rpc.fn_session_touch': { ok: true }, ...answers })
  client.db = { ...fake.db, auth: { signOut } }
  const screen = await screenOf(() => SessionGuard())
  leave = screen.leave
  const asked = (name: string) => fake.calls.filter(c => c.on === `rpc.${name}`).map(c => c.value)
  return { asked, answers: fake.answers, ...screen }
}
beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
})
afterEach(async () => {
  await leave?.()
  leave = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

it('registers the device every minute under one id, and signs out once with the reason of the server', async () => {
  const { asked, answers, does } = await guarded({})
  await does(() => vi.advanceTimersByTime(60_000))
  const touches = asked('fn_session_touch') as { p_device: string; p_device_id: string }[]
  expect(touches).toHaveLength(2)
  expect(touches[0].p_device).toBe('browser')
  expect(touches[0].p_device_id).toBeTruthy()
  expect(touches[1].p_device_id).toBe(touches[0].p_device_id)
  expect(signOut).not.toHaveBeenCalled()

  answers['rpc.fn_session_touch'] = { error: { message: 'no connection' } }
  await does(() => document.dispatchEvent(new Event('visibilitychange')))
  expect(signOut).not.toHaveBeenCalled() // a lost connection signs nobody out

  answers['rpc.fn_session_touch'] = { ok: false, reason: 'idle' }
  await does(() => vi.advanceTimersByTime(60_000))
  await does(() => vi.advanceTimersByTime(60_000))
  expect(signOut).toHaveBeenCalledTimes(1)
  expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
  expect(note.mock.calls).toEqual([['Your session ended after a period of no activity. Sign in again.']])
})

it('leaves again when BACK shows the old page after the session ended', async () => {
  const { does } = await guarded({ 'rpc.fn_session_touch': { ok: false, reason: 'limit' } })
  expect(signOut).toHaveBeenCalledTimes(1)
  const shown = (persisted: boolean) =>
    does(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted })))
  await shown(false)
  expect(signOut).toHaveBeenCalledTimes(1)
  await shown(true)
  expect(signOut).toHaveBeenCalledTimes(2)
})

it('knows a phone by its name', async () => {
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)' })
  const { asked } = await guarded({})
  expect(asked('fn_session_touch')).toMatchObject([{ p_device: 'mobile' }])
})

it('tells the server at once about a driven browser, and leaves when it is not allowed', async () => {
  vi.stubGlobal('navigator', { userAgent: 'HeadlessChrome/140' })
  const { asked } = await guarded({
    'rpc.fn_session_policy': { bot_check: true },
    'rpc.fn_session_flag_bot': { ok: false },
  })
  expect(asked('fn_session_flag_bot')).toEqual([{ p_signal: 'user agent: HeadlessChrome' }])
  expect(note.mock.calls[0][0]).toContain('automated (non-human) use')
})

it('counts clicks and typing without a hand, not the hidden links of the app itself', async () => {
  const { asked, does } = await guarded({ 'rpc.fn_session_policy': { bot_check: true } })
  document.body.innerHTML = '<button>Save</button><a download href="blob:x">file</a><input>'
  const [button, link, field] = ['button', 'a', 'input'].map(t => document.querySelector<HTMLElement>(t)!)
  for (const el of [button, link]) Object.defineProperty(el, 'offsetParent', { value: document.body })
  link.addEventListener('click', e => e.preventDefault())
  await does(() => {
    link.click()
    link.click()
    button.click()
  })
  expect(asked('fn_session_flag_bot')).toEqual([])
  await does(() => button.click())
  expect(asked('fn_session_flag_bot')).toEqual([{ p_signal: 'clicks injected by a script' }])
  const type = () => field.dispatchEvent(new Event('input', { bubbles: true }))
  await does(type)
  await does(type)
  expect(asked('fn_session_flag_bot')).toHaveLength(2)
})

it('does not watch when the check is off', async () => {
  vi.stubGlobal('navigator', { userAgent: 'HeadlessChrome/140' })
  const { asked } = await guarded({ 'rpc.fn_session_policy': { bot_check: false } })
  expect(asked('fn_session_flag_bot')).toEqual([])
})

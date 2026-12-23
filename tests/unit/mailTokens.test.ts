import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'

// The access tokens of mailboxes connected with Google or Microsoft (src/features/messaging/lib/google.ts).
const now = vi.hoisted(() => ({ admin: {} }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.admin }))

const KEYS = { client_id: 'id', client_secret: 'secret' }
const world = (answers: Record<string, unknown> = {}) => {
  const db = fakeDb({ 'rpc.fn_google_oauth_client': KEYS, 'rpc.fn_microsoft_oauth_client': KEYS, ...answers })
  now.admin = db.db
  return db
}
const web = vi.fn()
const says = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const asked = (nth = 0) => Object.fromEntries(web.mock.calls[nth]![1].body as URLSearchParams)
let mail: typeof import('@/features/messaging/lib/google')

beforeEach(async () => {
  vi.resetModules() // the tokens are kept between calls
  web.mockReset()
  vi.stubGlobal('fetch', web)
  mail = await import('@/features/messaging/lib/google')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
const google = { auth: 'google', refresh_token: 'r1' }
const microsoft = { auth: 'microsoft', refresh_token: 'r1' }

it('a mailbox with a password needs no token; one without a sign-in says so', async () => {
  const box = { auth: null, password: 'p' }
  expect(await mail.withToken(box)).toBe(box)
  await expect(mail.withToken({ auth: 'google' })).rejects.toThrow('This mailbox has no sign-in saved')
  expect(web).not.toHaveBeenCalled()
})

it('a Google token is asked for once and kept until a minute before its end', async () => {
  vi.useFakeTimers()
  world()
  web.mockImplementation(async () => says({ access_token: `t${web.mock.calls.length}`, expires_in: 3600 }))
  expect(await mail.withToken(google)).toEqual({ ...google, accessToken: 't1' })
  expect(asked()).toEqual({ ...KEYS, grant_type: 'refresh_token', refresh_token: 'r1' })
  vi.advanceTimersByTime(3539_000)
  expect((await mail.withToken(google)).accessToken).toBe('t1')
  vi.advanceTimersByTime(1_000)
  expect((await mail.withToken(google)).accessToken).toBe('t2')
})

it('the new refresh token of Microsoft is saved in the place of the old one, and known at once', async () => {
  const db = world()
  web.mockResolvedValue(says({ access_token: 't', refresh_token: 'r2' }))
  expect((await mail.withToken(microsoft)).accessToken).toBe('t')
  expect(asked().scope).toContain('IMAP.AccessAsUser.All')
  const saved = db.calls.find(c => c.on === 'rpc.fn_email_rotate_refresh')
  expect(saved?.value).toEqual({ p_old: 'r1', p_new: 'r2' })
  await mail.withToken({ ...microsoft, refresh_token: 'r2' })
  expect(web).toHaveBeenCalledTimes(1)
})

it('the same refresh token is not saved again', async () => {
  const db = world()
  web.mockResolvedValue(says({ access_token: 't', refresh_token: 'r1' }))
  await mail.withToken(microsoft)
  expect(db.calls.some(c => c.on === 'rpc.fn_email_rotate_refresh')).toBe(false)
})

it.each([
  [google, says({ error: 'invalid_grant' }, 400), 'Google sign-in expired or was removed. Reconnect the mailbox'],
  [microsoft, says({ error: 'invalid_grant' }, 400), 'Reconnect the mailbox with "Sign in with Microsoft"'],
  [microsoft, says({ error_description: 'No\r\nTrace: 1' }, 400), /^Microsoft sign-in failed: No$/],
  [google, says({ error: 'busy' }, 503), 'Google sign-in failed: busy'],
  [google, new Response('<html>', { status: 502 }), 'Google sign-in failed: 502'],
  [google, says({}), 'Google sign-in failed: 200'],
])('a refusal is told in words: %o', async (box, answer, why) => {
  world()
  web.mockResolvedValue(answer)
  await expect(mail.withToken(box)).rejects.toThrow(why)
})

it('no answer, no keys, and keys that cannot be read are three different things', async () => {
  world()
  web.mockRejectedValue(new TypeError('fetch failed'))
  await expect(mail.withToken(google)).rejects.toThrow('Google did not answer')
  world({ 'rpc.fn_google_oauth_client': { client_id: 'id' } })
  expect(await mail.googleClient()).toBeNull()
  await expect(mail.withToken(google)).rejects.toThrow('Google sign-in is not set up')
  world({ 'rpc.fn_google_oauth_client': { error: { message: 'down' } } })
  await expect(mail.withToken(google)).rejects.toThrow('The Google sign-in cannot be read now')
})

it('the address a person signed in with is read from the token of Microsoft', () => {
  const token = `x.${Buffer.from(JSON.stringify({ email: 'a@b.example' })).toString('base64url')}.y`
  expect(mail.idTokenClaims(token)).toEqual({ email: 'a@b.example' })
  expect([mail.idTokenClaims('x.y'), mail.idTokenClaims(undefined)]).toEqual([{}, {}])
})

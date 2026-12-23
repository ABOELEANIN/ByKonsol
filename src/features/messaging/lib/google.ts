import { createAdminClient } from '@/infra/supabase/admin'
import { emailRotateRefresh, googleOauthClient, microsoftOauthClient } from '../data/mailAuth'

/** Server-only helpers for Gmail mailboxes connected with "Sign in with Google". */

export const GOOGLE_SCOPES = ['https://mail.google.com/', 'openid', 'email', 'profile']

type Keys = { client_id: string; client_secret: string }
type Asked = PromiseLike<{ data: unknown; error: { message: string } | null }>

/** The keys of a sign-in service, null when it is not set up; `unread` when the database did not answer. */
async function keysOf(asked: Asked): Promise<{ keys: Keys | null; unread: boolean }> {
  const { data, error } = await asked
  const c = data as Partial<Keys> | null
  const keys = c?.client_id && c.client_secret ? { client_id: c.client_id, client_secret: c.client_secret } : null
  return { keys, unread: !!error }
}
const googleKeys = () => keysOf(googleOauthClient(createAdminClient()))
const microsoftKeys = () => keysOf(microsoftOauthClient(createAdminClient()))
export const googleClient = async () => (await googleKeys()).keys
export const microsoftClient = async () => (await microsoftKeys()).keys

export function redirectUri(origin: string) {
  return `${origin.replace(/\/$/, '')}/api/email/oauth/google/callback`
}

const cache = new Map<string, { token: string; exp: number }>()

/** Google and Microsoft normally answer within a second; a call that hangs must not hold the mailboxes behind it. */
const TIMEOUT_MS = 15_000
type Tokens = { access_token: string; expires_in?: number; refresh_token?: string }

/** Asks Google or Microsoft for a new access token. */
async function refreshed(
  who: 'Google' | 'Microsoft',
  url: string,
  { keys, unread }: Awaited<ReturnType<typeof keysOf>>,
  more: Record<string, string>,
): Promise<Tokens> {
  if (unread) throw new Error(`The ${who} sign-in cannot be read now. Try again in a moment.`)
  if (!keys) throw new Error(`${who} sign-in is not set up. The Portal Super Admin adds it in Email Setup.`)
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...keys, grant_type: 'refresh_token', ...more }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => null)
  if (!r) throw new Error(`${who} did not answer. Try again in a moment.`)
  const j = await r.json().catch(() => ({}))
  if (r.ok && j.access_token) return j
  throw new Error(
    j.error === 'invalid_grant'
      ? `${who} sign-in expired or was removed. Reconnect the mailbox with "Sign in with ${who}" in Email Setup.`
      : `${who} sign-in failed: ${String(j.error_description || j.error || r.status).split('\r\n')[0]}`,
  )
}

const endOf = (t: Tokens) => Date.now() + (Number(t.expires_in) || 3000) * 1000
const known = (refreshToken: string) => {
  const hit = cache.get(refreshToken)
  return hit && hit.exp > Date.now() + 60_000 ? hit.token : null
}

/** Turns a stored refresh token into a short-lived access token (cached for its lifetime). */
async function googleAccessToken(refreshToken: string): Promise<string> {
  const hit = known(refreshToken)
  if (hit) return hit
  const more = { refresh_token: refreshToken }
  const t = await refreshed('Google', 'https://oauth2.googleapis.com/token', await googleKeys(), more)
  cache.set(refreshToken, { token: t.access_token, exp: endOf(t) })
  return t.access_token
}

// ---------- Microsoft (Outlook.com and Microsoft 365) ----------

export const MS_SCOPES = [
  'offline_access',
  'openid',
  'email',
  'profile',
  'https://outlook.office.com/IMAP.AccessAsUser.All',
  'https://outlook.office.com/SMTP.Send',
]
export const MS_AUTH = 'https://login.microsoftonline.com/common/oauth2/v2.0'

export function msRedirectUri(origin: string) {
  return `${origin.replace(/\/$/, '')}/api/email/oauth/microsoft/callback`
}

/** Microsoft issues a new refresh token on each refresh; the newest is saved so access never lapses. */
async function microsoftAccessToken(refreshToken: string): Promise<string> {
  const hit = known(refreshToken)
  if (hit) return hit
  const more = { refresh_token: refreshToken, scope: MS_SCOPES.join(' ') }
  const t = await refreshed('Microsoft', `${MS_AUTH}/token`, await microsoftKeys(), more)
  const entry = { token: t.access_token, exp: endOf(t) }
  cache.set(refreshToken, entry)
  if (t.refresh_token && t.refresh_token !== refreshToken) {
    cache.set(t.refresh_token, entry)
    await emailRotateRefresh(createAdminClient(), { p_old: refreshToken, p_new: t.refresh_token })
  }
  return t.access_token
}

/** Reads the signed-in address from the id_token Microsoft returned directly to us over TLS. */
export function idTokenClaims(idToken: string | undefined): Record<string, unknown> {
  try {
    return JSON.parse(Buffer.from(String(idToken || '').split('.')[1] || '', 'base64url').toString('utf8'))
  } catch {
    return {}
  }
}

/** Adds an access token to saved mailbox details when the mailbox uses Google or Microsoft sign-in. */
export async function withToken<T extends { auth?: string | null; refresh_token?: string | null }>(
  c: T,
): Promise<T & { accessToken?: string }> {
  if (c.auth !== 'google' && c.auth !== 'microsoft') return c
  if (!c.refresh_token) throw new Error('This mailbox has no sign-in saved. Reconnect it in Email Setup.')
  return {
    ...c,
    accessToken:
      c.auth === 'google' ? await googleAccessToken(c.refresh_token) : await microsoftAccessToken(c.refresh_token),
  }
}

/** True when the mailbox can sign in (a password, or a Google / Microsoft sign-in). */
export const hasLogin = (
  c: { password?: string | null; refresh_token?: string | null; auth?: string | null } | null | undefined,
) => !!c && (c.auth === 'google' || c.auth === 'microsoft' ? !!c.refresh_token : !!c.password)

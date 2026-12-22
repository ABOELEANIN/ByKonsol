import { createAdminClient } from '@/infra/supabase/admin'
import { emailRotateRefresh, googleOauthClient, microsoftOauthClient } from '../data/mailAuth'

/** Server-only helpers for Gmail mailboxes connected with "Sign in with Google". */

export const GOOGLE_SCOPES = ['https://mail.google.com/', 'openid', 'email', 'profile']

export async function googleClient(): Promise<{ client_id: string; client_secret: string } | null> {
  const admin = createAdminClient()
  const { data } = await googleOauthClient(admin)
  const c = data as { client_id?: string; client_secret?: string } | null
  return c?.client_id && c?.client_secret ? { client_id: c.client_id, client_secret: c.client_secret } : null
}

export function redirectUri(origin: string) {
  return `${origin.replace(/\/$/, '')}/api/email/oauth/google/callback`
}

const cache = new Map<string, { token: string; exp: number }>()

/** Turns a stored refresh token into a short-lived access token (cached for its lifetime). */
async function googleAccessToken(refreshToken: string): Promise<string> {
  const hit = cache.get(refreshToken)
  if (hit && hit.exp > Date.now() + 60_000) return hit.token
  const c = await googleClient()
  if (!c) throw new Error('Google sign-in is not set up. The Portal Super Admin adds it in Email Setup.')
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: c.client_id,
      client_secret: c.client_secret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.access_token) {
    throw new Error(
      j.error === 'invalid_grant'
        ? 'Google sign-in expired or was removed. Reconnect the mailbox with "Sign in with Google" in Email Setup.'
        : `Google sign-in failed: ${j.error_description || j.error || r.status}`,
    )
  }
  cache.set(refreshToken, { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3000) * 1000 })
  return j.access_token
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

export async function microsoftClient(): Promise<{ client_id: string; client_secret: string } | null> {
  const admin = createAdminClient()
  const { data } = await microsoftOauthClient(admin)
  const c = data as { client_id?: string; client_secret?: string } | null
  return c?.client_id && c?.client_secret ? { client_id: c.client_id, client_secret: c.client_secret } : null
}
export function msRedirectUri(origin: string) {
  return `${origin.replace(/\/$/, '')}/api/email/oauth/microsoft/callback`
}

/** Microsoft issues a new refresh token on each refresh; the newest is saved so access never lapses. */
async function microsoftAccessToken(refreshToken: string): Promise<string> {
  const hit = cache.get(refreshToken)
  if (hit && hit.exp > Date.now() + 60_000) return hit.token
  const c = await microsoftClient()
  if (!c) throw new Error('Microsoft sign-in is not set up. The Portal Super Admin adds it in Email Setup.')
  const r = await fetch(`${MS_AUTH}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: c.client_id,
      client_secret: c.client_secret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
      scope: MS_SCOPES.join(' '),
    }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.access_token) {
    throw new Error(
      j.error === 'invalid_grant'
        ? 'Microsoft sign-in expired or was removed. Reconnect the mailbox with "Sign in with Microsoft" in Email Setup.'
        : `Microsoft sign-in failed: ${(j.error_description || j.error || r.status).toString().split('\r\n')[0]}`,
    )
  }
  const exp = Date.now() + (Number(j.expires_in) || 3000) * 1000
  cache.set(refreshToken, { token: j.access_token, exp })
  if (j.refresh_token && j.refresh_token !== refreshToken) {
    cache.set(j.refresh_token, { token: j.access_token, exp })
    await emailRotateRefresh(createAdminClient(), { p_old: refreshToken, p_new: j.refresh_token })
  }
  return j.access_token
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

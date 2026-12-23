import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/infra/supabase/server'
import { readCookie, readQuery, text } from '@/infra/http/input'
import { MS_AUTH, MS_SCOPES, idTokenClaims, microsoftClient, msRedirectUri } from '@/features/messaging/mailServer'
import { emailSaveMicrosoft } from '@/features/messaging/api'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Microsoft sends the user back here; we swap the code for a lasting sign-in and save the mailbox. */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin
  const saved = readCookie(req.cookies.get('byk_ms_oauth')?.value, { state: text, kind: text, fn: text, uid: text })
  const hash = saved.kind === 'shared' && saved.fn ? `#fn-${saved.fn}` : ''
  const done = (q: string) => {
    const res = NextResponse.redirect(`${origin}/email-setup?${q}${hash}`)
    res.cookies.set('byk_ms_oauth', '', { path: '/api/email/oauth/microsoft', maxAge: 0 })
    return res
  }
  const fail = (m: string) => done('oauth_error=' + encodeURIComponent(m))

  const p = readQuery(req, { error: text, state: text, code: text, error_description: text })
  if (p.error) {
    const d = p.error_description.split(/\r?\n/)[0]
    if (p.error === 'access_denied')
      return fail(
        /admin/i.test(d)
          ? `Your Microsoft 365 admin must approve ByKonsol first. Microsoft said: ${d}`
          : 'Microsoft sign-in was cancelled',
      )
    return fail(`Microsoft said: ${d || p.error}`)
  }
  if (!saved.state || p.state !== saved.state)
    return fail('The sign-in took too long or was opened in another browser. Please try again.')

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || user.id !== saved.uid) return fail('Please sign in to ByKonsol again, then retry')

  const c = await microsoftClient()
  if (!c) return fail('Microsoft sign-in is not set up yet')
  const tr = await fetch(`${MS_AUTH}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: p.code,
      client_id: c.client_id,
      client_secret: c.client_secret,
      redirect_uri: msRedirectUri(origin),
      grant_type: 'authorization_code',
      scope: MS_SCOPES.join(' '),
    }),
  })
  const tok = await tr.json().catch(() => ({}))
  if (!tr.ok || !tok.access_token)
    return fail(
      `Microsoft refused the sign-in: ${String(tok.error_description || tok.error || tr.status).split(/\r?\n/)[0]}`,
    )
  if (!/IMAP\.AccessAsUser\.All/i.test(String(tok.scope || '')))
    return fail('Microsoft did not grant mail access. Accept all the permissions it asks for, then try again')

  const claims = idTokenClaims(tok.id_token)
  const email = String(claims.email || claims.preferred_username || '').toLowerCase()
  if (!email.includes('@')) return fail('Microsoft did not share the email address')

  const { error } = await emailSaveMicrosoft(supabase, {
    p_kind: saved.kind === 'shared' ? 'shared' : 'personal',
    p_function: saved.kind === 'shared' ? saved.fn : null,
    p_email: email,
    p_refresh_token: tok.refresh_token || '',
    p_display_name: saved.kind === 'shared' ? null : (claims.name as string | undefined) || null,
  })
  if (error) return fail(error.message)
  return done('oauth_ok=' + encodeURIComponent(email) + '&via=Microsoft')
}

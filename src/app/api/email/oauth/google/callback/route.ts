import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/infra/supabase/server'
import { googleClient, redirectUri } from '@/features/messaging/mailServer'
import { emailSaveGoogle } from '@/features/messaging/api'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Google sends the user back here; we swap the code for a lasting sign-in and save the mailbox. */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin
  let saved: { state?: string; kind?: string; fn?: string; uid?: string } = {}
  try {
    saved = JSON.parse(req.cookies.get('byk_g_oauth')?.value || '{}')
  } catch {}
  const hash = saved.kind === 'shared' && saved.fn ? `#fn-${saved.fn}` : ''
  const done = (q: string) => {
    const res = NextResponse.redirect(`${origin}/email-setup?${q}${hash}`)
    res.cookies.set('byk_g_oauth', '', { path: '/api/email/oauth/google', maxAge: 0 })
    return res
  }
  const fail = (m: string) => done('google_error=' + encodeURIComponent(m))

  const p = req.nextUrl.searchParams
  if (p.get('error'))
    return fail(p.get('error') === 'access_denied' ? 'Google sign-in was cancelled' : `Google said: ${p.get('error')}`)
  if (!saved.state || p.get('state') !== saved.state)
    return fail('The sign-in took too long or was opened in another browser. Please try again.')

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || user.id !== saved.uid) return fail('Please sign in to ByKonsol again, then retry')

  const c = await googleClient()
  if (!c) return fail('Google sign-in is not set up yet')
  const tr = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: p.get('code') || '',
      client_id: c.client_id,
      client_secret: c.client_secret,
      redirect_uri: redirectUri(origin),
      grant_type: 'authorization_code',
    }),
  })
  const tok = await tr.json().catch(() => ({}))
  if (!tr.ok || !tok.access_token)
    return fail(`Google refused the sign-in: ${tok.error_description || tok.error || tr.status}`)
  if (!String(tok.scope || '').includes('https://mail.google.com/'))
    return fail('Please tick the box that lets ByKonsol read, send and organise your Gmail, then try again')

  const ui = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${tok.access_token}` },
  })
  const info = await ui.json().catch(() => ({}))
  if (!info.email) return fail('Google did not share the email address')

  const { error } = await emailSaveGoogle(supabase, {
    p_kind: saved.kind === 'shared' ? 'shared' : 'personal',
    p_function: saved.kind === 'shared' ? (saved.fn ?? null) : null,
    p_email: String(info.email),
    p_refresh_token: tok.refresh_token || '',
    p_display_name: saved.kind === 'shared' ? null : info.name || null,
  })
  if (error) return fail(error.message)
  return done('google=' + encodeURIComponent(String(info.email)))
}

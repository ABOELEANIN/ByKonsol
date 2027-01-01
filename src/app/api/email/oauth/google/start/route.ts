import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import { through } from '@/infra/http/open'
import { createClient } from '@/infra/supabase/server'
import { id, NO_ID, oneOf, readQuery } from '@/infra/http/input'
import { GOOGLE_SCOPES, googleClient, redirectUri } from '@/features/messaging/mailServer'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Sends the user to Google to connect a Gmail mailbox (personal, or a function's shared mailbox). */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin
  const back = (q: string) => NextResponse.redirect(origin + through(`/settings?open=e-mail&${q}`))
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.redirect(`${origin}/login`)

  const asked = readQuery(req, { kind: oneOf('shared'), function: id })
  const kind = asked.kind ?? 'personal'
  const fn = asked.function
  if (kind === 'shared' && (!fn || fn === NO_ID))
    return back('google_error=' + encodeURIComponent('Choose the function first'))

  const c = await googleClient()
  if (!c)
    return back(
      'google_error=' +
        encodeURIComponent(
          'Google sign-in is not set up yet. The Portal Super Admin adds it at the top of Email Setup.',
        ),
    )

  const state = randomBytes(24).toString('hex')
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: c.client_id,
    redirect_uri: redirectUri(origin),
    response_type: 'code',
    scope: GOOGLE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
    ...(user.email ? { login_hint: user.email } : {}),
  }).toString()
  const res = NextResponse.redirect(url.toString())
  res.cookies.set('byk_g_oauth', JSON.stringify({ state, kind, fn, uid: user.id }), {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/api/email/oauth/google',
    maxAge: 600,
  })
  return res
}

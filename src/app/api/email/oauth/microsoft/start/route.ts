import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import { through } from '@/infra/http/open'
import { createClient } from '@/infra/supabase/server'
import { id, NO_ID, oneOf, readQuery, text } from '@/infra/http/input'
import { MS_AUTH, MS_SCOPES, microsoftClient, msRedirectUri } from '@/features/messaging/mailServer'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Sends the user to Microsoft to connect an Outlook.com or Microsoft 365 mailbox. */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin
  const back = (q: string) => NextResponse.redirect(origin + through(`/settings?open=e-mail&${q}`))
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.redirect(`${origin}/login`)

  const asked = readQuery(req, { kind: oneOf('shared'), function: id, hint: text })
  const kind = asked.kind ?? 'personal'
  const fn = asked.function
  if (kind === 'shared' && (!fn || fn === NO_ID))
    return back('oauth_error=' + encodeURIComponent('Choose the function first'))

  const c = await microsoftClient()
  if (!c)
    return back(
      'oauth_error=' +
        encodeURIComponent(
          'Microsoft sign-in is not set up yet. The Portal Super Admin adds it at the top of Email Setup.',
        ),
    )

  const state = randomBytes(24).toString('hex')
  const { hint } = asked
  const url = new URL(`${MS_AUTH}/authorize`)
  url.search = new URLSearchParams({
    client_id: c.client_id,
    redirect_uri: msRedirectUri(origin),
    response_type: 'code',
    response_mode: 'query',
    scope: MS_SCOPES.join(' '),
    state,
    prompt: 'select_account',
    ...(hint.includes('@') ? { login_hint: hint } : {}),
  }).toString()
  const res = NextResponse.redirect(url.toString())
  res.cookies.set('byk_ms_oauth', JSON.stringify({ state, kind, fn, uid: user.id }), {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/api/email/oauth/microsoft',
    maxAge: 600,
  })
  return res
}

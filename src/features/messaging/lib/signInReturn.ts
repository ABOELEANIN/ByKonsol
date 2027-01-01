import { through } from '@/infra/http/open'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/infra/supabase/server'
import { readCookie, readQuery, text } from '@/infra/http/input'

// Google and Microsoft send a person back here after they allowed ByKONSOL to use their mailbox.

/** What the provider gave for the code; its shape is checked where a value is used. */
type Token = Record<string, unknown> & { access_token?: string; refresh_token?: string }
type SaveArgs = {
  p_kind: 'shared' | 'personal'
  p_function: string | null
  p_email: string
  p_refresh_token: string
  p_display_name: string | null
}
type Asked = { error: string; error_description: string }

export type MailProvider = {
  name: string
  cookie: string
  path: string
  /** The words in the address of the setup page: one for a failure, one for success. */
  failure: string
  success: (email: string) => string
  /** Why the person comes back without a permission. */
  refused: (p: Asked) => string
  client: () => Promise<{ client_id: string; client_secret: string } | null>
  tokenUrl: string
  redirectUri: (origin: string) => string
  scope?: string
  /** Did the person allow reading and sending mail? Else what to do. */
  mailAllowed: (scope: string) => boolean
  allowMail: string
  who: (t: Token) => Promise<{ email: string; name: string | null }> | { email: string; name: string | null }
  save: (
    db: Awaited<ReturnType<typeof createClient>>,
    args: SaveArgs,
  ) => PromiseLike<{ error: { message: string } | null }>
}

const firstLine = (x: unknown) => String(x).split(/\r?\n/)[0]

/** Swaps the code for a lasting sign-in. */
async function tokenFor(provider: MailProvider, origin: string, code: string): Promise<Token> {
  const c = await provider.client()
  if (!c) throw new Error(`${provider.name} sign-in is not set up yet`)
  const answer = await fetch(provider.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: c.client_id,
      client_secret: c.client_secret,
      redirect_uri: provider.redirectUri(origin),
      grant_type: 'authorization_code',
      ...(provider.scope ? { scope: provider.scope } : {}),
    }),
  })
  const token: Token = await answer.json().catch(() => ({}))
  if (!answer.ok || !token.access_token)
    throw new Error(
      `${provider.name} refused the sign-in: ${firstLine(token.error_description || token.error || answer.status)}`,
    )
  if (!provider.mailAllowed(String(token.scope || ''))) throw new Error(provider.allowMail)
  return token
}

type Saved = { state: string; kind: string; fn: string; uid: string }
/** Checks the way back, saves the mailbox and gives its address. Fails with the words for the person. */
async function saveMailbox(req: NextRequest, provider: MailProvider, saved: Saved) {
  const p = readQuery(req, { error: text, state: text, code: text, error_description: text })
  if (p.error) throw new Error(provider.refused(p))
  if (!saved.state || p.state !== saved.state)
    throw new Error('The sign-in took too long or was opened in another browser. Please try again.')
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user || user.id !== saved.uid) throw new Error('Please sign in to MyLogistics again, then retry')

  const token = await tokenFor(provider, req.nextUrl.origin, p.code)
  const { email, name } = await provider.who(token)
  if (!email.includes('@')) throw new Error(`${provider.name} did not share the email address`)
  const use =
    saved.kind === 'shared'
      ? { p_kind: 'shared' as const, p_function: saved.fn, p_display_name: null }
      : { p_kind: 'personal' as const, p_function: null, p_display_name: name }
  const { error } = await provider.save(supabase, {
    ...use,
    p_email: email,
    p_refresh_token: token.refresh_token || '',
  })
  if (error) throw new Error(error.message)
  return email
}

export async function mailSignInReturned(req: NextRequest, provider: MailProvider) {
  const saved = readCookie(req.cookies.get(provider.cookie)?.value, { state: text, kind: text, fn: text, uid: text })
  const query = await saveMailbox(req, provider, saved).then(
    provider.success,
    e => `${provider.failure}=${encodeURIComponent((e as Error).message)}`,
  )
  const hash = saved.kind === 'shared' && saved.fn ? `#fn-${saved.fn}` : ''
  const res = NextResponse.redirect(req.nextUrl.origin + through(`/settings?open=e-mail&${query}${hash}`))
  res.cookies.set(provider.cookie, '', { path: provider.path, maxAge: 0 })
  return res
}

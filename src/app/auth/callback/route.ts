import { through } from '@/infra/http/open'
import type { User } from '@supabase/supabase-js'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/infra/supabase/server'
import type { AnyDb } from '@/infra/supabase/types'
import { createAdminClient } from '@/infra/supabase/admin'
import { readQuery, text } from '@/infra/http/input'
import { authLoginForEmail, endActing, profileById } from '@/infra/session/auth'
import { loginNoteCookie } from '@/infra/session/loginNote'

export const dynamic = 'force-dynamic'

const AGAIN = 'Sign-in did not complete. Please try again.'
const SWITCHED_OFF = 'This MyLogistics account is switched off. Ask your organization admin.'

/** Why the other side sent the person back without a sign-in. */
const refusedBecause = (d: string) =>
  /provider is not enabled/i.test(d)
    ? 'That sign-in option is not switched on yet.'
    : /signups? not allowed/i.test(d)
      ? 'New registrations are not open yet. If you already have a MyLogistics account, sign in with your username and password.'
      : `Sign-in did not complete: ${d}`

/**
 * Company SSO (SAML): Supabase signs the person in as a separate SSO account. Hands the session over to their ByKONSOL login
 * with the same email; the throwaway SSO account goes (it is recreated on the next SSO sign-in). Answers why it did not work.
 */
async function handOver(supabase: Awaited<ReturnType<typeof createClient>>, admin: AnyDb, sso: User): Promise<string> {
  const email = String(sso.email || '').toLowerCase()
  const login = email ? await authLoginForEmail(admin, { p_email: email }) : { data: null, error: null }
  await supabase.auth.signOut()
  await admin.auth.admin.deleteUser(sso.id).catch(() => {})
  if (login.error) return AGAIN
  if (!login.data)
    return `Your organization sign-in worked, but no MyLogistics account uses ${email || 'that email'}. Ask your organization admin to create your login with this email.`
  const profile = await profileById(admin, login.data as string)
  if (profile.error) return AGAIN
  if (profile.data?.is_active === false) return SWITCHED_OFF
  return openSession(supabase, admin, email)
}

async function openSession(supabase: Awaited<ReturnType<typeof createClient>>, admin: AnyDb, email: string) {
  const { data: link, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  const token_hash = link?.properties?.hashed_token
  if (error || !token_hash) return `Organization sign-in could not be completed: ${error?.message || 'no session'}`
  const opened = await supabase.auth.verifyOtp({ type: 'magiclink', token_hash })
  return opened.error ? `Organization sign-in could not be completed: ${opened.error.message}` : ''
}

// A profile that cannot be read is not "nobody yet": this person would be asked to register again
const shutOut = ({ data, error }: Awaited<ReturnType<typeof profileById>>) => {
  if (error) return AGAIN
  return data?.is_active === false ? SWITCHED_OFF : ''
}
/** Whether somebody signed in with Google or LinkedIn is known here; one who may not enter is signed out again. */
async function enter(supabase: Awaited<ReturnType<typeof createClient>>, admin: AnyDb, u: User) {
  const profile = await profileById(admin, u.id)
  const refused = shutOut(profile)
  if (refused) await supabase.auth.signOut()
  return { refused, isNew: !profile.data }
}
const isSso = (u: User) => u.is_sso_user || String(u.app_metadata?.provider || '').startsWith('sso')

const reasonOf = (p: { error: string; error_description: string }) =>
  (p.error && (p.error_description || p.error)).replace(/\+/g, ' ')

/** Signs in with the code; where the person goes next, or why they may not enter. linked: the account that is being linked. */
async function signIn(code: string, linked: string): Promise<{ refused?: string; to?: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.exchangeCodeForSession(code)
  if (error || !data.user) return { refused: `Sign-in failed: ${error?.message || 'no account returned'}` }
  const u = data.user
  const admin = createAdminClient()
  if (isSso(u)) return { refused: await handOver(supabase, admin, u), to: '/start' }
  const { refused, isNew } = await enter(supabase, admin, u)
  if (isNew) return { refused, to: '/onboarding' }
  return { refused, to: linked ? `/inbox?linked=${encodeURIComponent(linked)}` : '/start' }
}

/**
 * Return point for "Sign in with Google / LinkedIn / company SSO" (and for linking either to an existing login).
 * A Google or LinkedIn sign-in that matches no ByKONSOL user goes to /onboarding, where the person registers their
 * company or says they already have a ByKONSOL account.
 */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin
  const p = readQuery(req, { link: text, error: text, error_description: text, code: text, provider: text })
  const linking = p.link === '1'
  const toLogin = (message: string) => {
    const res = NextResponse.redirect(`${origin}/login`)
    res.cookies.set(loginNoteCookie(message, req.nextUrl.protocol === 'https:'))
    return res
  }

  const d = reasonOf(p)
  if (d && linking) return NextResponse.redirect(origin + through(`/inbox?link_error=${encodeURIComponent(d)}`))
  if (d) return toLogin(refusedBecause(d))
  const { code } = p
  if (!code) return toLogin(AGAIN)

  const { refused, to } = await signIn(code, linking ? p.provider || 'account' : '')
  if (!refused && !linking) await endActing(await createClient(), null)
  return refused ? toLogin(refused) : NextResponse.redirect(origin + through(to!))
}

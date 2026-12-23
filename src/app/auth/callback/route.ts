import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/infra/supabase/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { readQuery, text } from '@/infra/http/input'
import { authLoginForEmail, profileById } from '@/infra/session/auth'
import { loginNoteCookie } from '@/infra/session/loginNote'

export const dynamic = 'force-dynamic'

const AGAIN = 'Sign-in did not complete. Please try again.'

/**
 * Return point for "Sign in with Google / LinkedIn / company SSO" (and for linking either to an existing login).
 * A Google or LinkedIn sign-in that matches no ByKonsol user goes to /onboarding, where the person registers their
 * company or says they already have a ByKonsol account.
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

  if (p.error) {
    const d = (p.error_description || p.error).replace(/\+/g, ' ')
    if (linking) return NextResponse.redirect(`${origin}/inbox?link_error=${encodeURIComponent(d)}`)
    return toLogin(
      /provider is not enabled/i.test(d)
        ? 'That sign-in option is not switched on yet.'
        : /signups? not allowed/i.test(d)
          ? 'New registrations are not open yet. If you already have a ByKonsol account, sign in with your username and password.'
          : `Sign-in did not complete: ${d}`,
    )
  }
  const { code } = p
  if (!code) return toLogin(AGAIN)

  const supabase = await createClient()
  const { data, error } = await supabase.auth.exchangeCodeForSession(code)
  if (error || !data.user) return toLogin(`Sign-in failed: ${error?.message || 'no account returned'}`)
  const u = data.user

  const admin = createAdminClient()

  // Company SSO (SAML): Supabase signs the person in as a separate SSO account. Hand the session over to their
  // ByKonsol login with the same email, then remove the throwaway SSO account (it is recreated on the next SSO sign-in).
  const isSso = u.is_sso_user || String(u.app_metadata?.provider || '').startsWith('sso')
  if (isSso) {
    const email = String(u.email || '').toLowerCase()
    const { data: target, error: unread } = email
      ? await authLoginForEmail(admin, { p_email: email })
      : { data: null, error: null }
    await supabase.auth.signOut()
    await admin.auth.admin.deleteUser(u.id).catch(() => {})
    if (unread) return toLogin(AGAIN)
    if (!target)
      return toLogin(
        `Your organization sign-in worked, but no ByKonsol account uses ${email || 'that email'}. Ask your organization admin to create your login with this email.`,
      )
    const { data: prof, error: profUnread } = await profileById(admin, target as string)
    if (profUnread) return toLogin(AGAIN)
    if (prof?.is_active === false) return toLogin('This ByKonsol account is switched off. Ask your organization admin.')
    const { data: link, error: linkErr } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
    const token_hash = link?.properties?.hashed_token
    if (linkErr || !token_hash)
      return toLogin(`Organization sign-in could not be completed: ${linkErr?.message || 'no session'}`)
    const { error: otpErr } = await supabase.auth.verifyOtp({ type: 'magiclink', token_hash })
    if (otpErr) return toLogin(`Organization sign-in could not be completed: ${otpErr.message}`)
    return NextResponse.redirect(`${origin}/start`)
  }

  const { data: profile, error: unread } = await profileById(admin, u.id)
  // a profile that cannot be read is not "nobody yet": this person would be asked to register again
  if (unread) {
    await supabase.auth.signOut()
    return toLogin(AGAIN)
  }
  if (!profile) return NextResponse.redirect(`${origin}/onboarding`)
  if (profile.is_active === false) {
    await supabase.auth.signOut()
    return toLogin('This ByKonsol account is switched off. Ask your organization admin.')
  }
  return NextResponse.redirect(
    `${origin}${linking ? `/inbox?linked=${encodeURIComponent(p.provider || 'account')}` : '/start'}`,
  )
}

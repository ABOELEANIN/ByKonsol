import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

/**
 * Return point for "Sign in with Google / LinkedIn / company SSO" (and for linking either to an existing login).
 * ByKonsol accounts are created by admins only: a LinkedIn sign-in that matches no ByKonsol user is refused
 * and the stray sign-in record Supabase made for it is removed.
 */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin
  const p = req.nextUrl.searchParams
  const linking = p.get('link') === '1'
  const toLogin = (m: string) => NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(m)}`)

  if (p.get('error')) {
    const d = (p.get('error_description') || p.get('error') || '').replace(/\+/g, ' ')
    if (linking) return NextResponse.redirect(`${origin}/inbox?link_error=${encodeURIComponent(d)}`)
    return toLogin(
      /provider is not enabled/i.test(d)
        ? 'That sign-in option is not switched on yet.'
        : `Sign-in did not complete: ${d}`,
    )
  }
  const code = p.get('code')
  if (!code) return toLogin('Sign-in did not complete. Please try again.')

  const supabase = await createClient()
  const { data, error } = await supabase.auth.exchangeCodeForSession(code)
  if (error || !data.user) return toLogin(`Sign-in failed: ${error?.message || 'no account returned'}`)
  const u = data.user

  const admin = createAdminClient()

  // Company SSO (SAML): Supabase signs the person in as a separate SSO account. Hand the session over to their
  // ByKonsol login with the same email, then remove the throwaway SSO account (it is recreated on the next SSO sign-in).
  const isSso = (u as any).is_sso_user || String(u.app_metadata?.provider || '').startsWith('sso')
  if (isSso) {
    const email = String(u.email || '').toLowerCase()
    const { data: target } = email ? await admin.rpc('fn_auth_login_for_email', { p_email: email }) : { data: null }
    await supabase.auth.signOut()
    await admin.auth.admin.deleteUser(u.id).catch(() => {})
    if (!target)
      return toLogin(
        `Your company sign-in worked, but no ByKonsol account uses ${email || 'that email'}. Ask your company admin to create your login with this email.`,
      )
    const { data: prof } = await admin
      .from('users')
      .select('*')
      .eq('id', target as string)
      .maybeSingle()
    if ((prof as any)?.is_active === false)
      return toLogin('This ByKonsol account is switched off. Ask your company admin.')
    const { data: link, error: linkErr } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
    const token_hash = link?.properties?.hashed_token
    if (linkErr || !token_hash)
      return toLogin(`Company sign-in could not be completed: ${linkErr?.message || 'no session'}`)
    const { error: otpErr } = await supabase.auth.verifyOtp({ type: 'magiclink', token_hash })
    if (otpErr) return toLogin(`Company sign-in could not be completed: ${otpErr.message}`)
    return NextResponse.redirect(`${origin}/home`)
  }

  const { data: profile } = await admin.from('users').select('*').eq('id', u.id).maybeSingle()
  if (!profile || (profile as any).is_active === false) {
    await supabase.auth.signOut()
    // Remove the empty sign-in record Supabase just created for an unknown LinkedIn account.
    const onlySocial =
      (u.identities || []).length > 0 &&
      (u.identities || []).every(i => i.provider === 'linkedin_oidc' || i.provider === 'google')
    const fresh = Date.now() - new Date(u.created_at).getTime() < 10 * 60_000
    if (!profile && onlySocial && fresh) await admin.auth.admin.deleteUser(u.id).catch(() => {})
    return toLogin(
      profile
        ? 'This ByKonsol account is switched off. Ask your company admin.'
        : `No ByKonsol account uses ${u.email || 'that email'}. Sign in with your username and password, then use “Link Google” or “Link LinkedIn” at the bottom of the menu, or ask your admin to set your login email to that address.`,
    )
  }
  return NextResponse.redirect(
    `${origin}${linking ? `/inbox?linked=${encodeURIComponent(p.get('provider') || 'account')}` : '/home'}`,
  )
}

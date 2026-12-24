// Service-role calls of registration and forgot password. Server only.
import { createAdminClient } from '@/infra/supabase/admin'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import type { FormCountry } from '../lib/phone'

type Admin = ReturnType<typeof createAdminClient>

interface RecoveryTarget {
  user_id: string
  /** The address the account signs in with (username accounts: name@portal.bykonsol.com) */
  login: string
  name: string
  language: string | null
  mail_to: string
}

/** public.fn_auth_rate_ok: false when the key was used too often */
export async function rateOk(admin: Admin, key: string, max: number, minutes: number) {
  const { data, error } = await admin.rpc('fn_auth_rate_ok', { p_key: key, p_max: max, p_minutes: minutes })
  return !error && data === true
}

/** public.fn_recovery_target: the account behind a username, login e-mail or recovery e-mail */
export async function recoveryTarget(admin: Admin, login: string) {
  const { data, error } = await admin.rpc('fn_recovery_target', { p_login: login })
  if (error) throw new Error(error.message)
  return recordOf<RecoveryTarget>(data)
}

/** public.fn_recovery_start: checks the current password and keeps a hashed code */
export const recoveryStart = (admin: Admin, user: string, password: string, email: string, codeHash: string) =>
  admin.rpc('fn_recovery_start', { p_user: user, p_password: password, p_email: email, p_code_hash: codeHash })

/** public.fn_recovery_verify */
export const recoveryVerify = (admin: Admin, user: string, codeHash: string) =>
  admin.rpc('fn_recovery_verify', { p_user: user, p_code_hash: codeHash })

/** public.users: does this sign-in belong to a company? */
export async function hasProfile(admin: Admin, user: string) {
  const { data, error } = await admin.from('users').select('id').eq('id', user).maybeSingle()
  if (error) throw new Error(error.message)
  return !!data
}

/** public.organization_signups: removes an unfinished registration. False when it was already sent. */
export async function dropDraft(admin: Admin, user: string) {
  const { data, error } = await admin.from('organization_signups').select('status').eq('user_id', user).maybeSingle()
  if (error) throw new Error(error.message)
  if (data && data.status !== 'DRAFT') return false
  if (data) {
    const { error: e } = await admin.from('organization_signups').delete().eq('user_id', user).eq('status', 'DRAFT')
    if (e) throw new Error(e.message)
  }
  return true
}

/** public.users: the Portal Super Admins with a real mailbox, for the "new registration" note */
export async function superAdminMails(admin: Admin) {
  const { data } = await admin
    .from('users')
    .select('email, language')
    .eq('portal_role', 'super_admin')
    .eq('is_active', true)
  return (data || [])
    .map(u => ({ email: String(u.email || ''), language: (u.language as string | null) || 'en' }))
    .filter(u => u.email && !u.email.endsWith('@portal.bykonsol.com'))
}

/** public.fn_signup_countries: the countries of Master Data with their dial prefix, phone and tax ID formats */
export async function formCountries(admin: Admin, lang: string) {
  const { data, error } = await admin.rpc('fn_signup_countries', { p_lang: lang })
  if (error) throw new Error(error.message)
  return rowsOf<FormCountry>(data).sort((a, b) => a.name.localeCompare(b.name, lang))
}

/** Sign-in of a connected mailbox, as public.fn_email_smtp_creds returns it. */
type PortalMailCred = {
  email?: string | null
  smtp_host: string
  smtp_port: number
  smtp_ssl?: boolean | null
  username: string
  password?: string | null
  auth?: string | null
  refresh_token?: string | null
}

/** The portal's own connected mailbox and its sign-in (public.fn_assistant_alert_mailbox, fn_email_smtp_creds) */
export async function portalMailbox(admin: Admin) {
  const { data: box } = await admin.rpc('fn_assistant_alert_mailbox')
  const mb = ((box || []) as { kind: string; mailbox_id: string }[])[0]
  if (!mb) return null
  const { data: cred } = await admin.rpc('fn_email_smtp_creds', { p_kind: mb.kind, p_mailbox: mb.mailbox_id })
  return (cred as PortalMailCred | null) || null
}

/** public.account_recovery: the recovery e-mail as it is now, and the address that waits for its code */
export const recoveryOf = (admin: Admin, user: string) =>
  admin.from('account_recovery').select('email, verified_at, pending_email').eq('user_id', user).maybeSingle()

/** public.account_recovery: puts the recovery e-mail back as it was */
export const recoveryRestore = (
  admin: Admin,
  user: string,
  was: { email: string | null; verified_at: string | null },
) => admin.from('account_recovery').update(was).eq('user_id', user)

/** public.users: the address that is shown and written to; the sign-in itself is in auth.users */
export const setUserEmail = (admin: Admin, user: string, email: string) =>
  admin.from('users').update({ email }).eq('id', user)

/** public.fn_demo_list: the demo organizations of the sign-in page */
export const demoList = (admin: Admin) => admin.rpc('fn_demo_list')

/** public.fn_demo_open: the sign-in e-mail of the Logistics Manager of a demo organization, null when it is not offered */
export const demoOpen = (admin: Admin, organization: string) =>
  admin.rpc('fn_demo_open', { p_organization: organization })

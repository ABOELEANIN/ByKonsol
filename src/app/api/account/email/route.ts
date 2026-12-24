import { NextResponse } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { refuse } from '@/infra/http/refuse'
import { getMe } from '@/infra/session/me'
import { readBody, text } from '@/infra/http/input'
import { codeHash, recoveryOf, recoveryRestore, recoveryVerify, setUserEmail } from '@/features/signup/server'

export const dynamic = 'force-dynamic'

const WRONG = 'Something went wrong. Please try again'
type Admin = ReturnType<typeof createAdminClient>

/** Writes the sign-in address first, and puts it back when the person's row refuses. */
async function moveLogin(admin: Admin, user: string, from: string, to: string) {
  const { error } = await admin.auth.admin.updateUserById(user, { email: to, email_confirm: true })
  if (error) return false
  const { error: unsaved } = await setUserEmail(admin, user, to)
  if (unsaved) await admin.auth.admin.updateUserById(user, { email: from, email_confirm: true })
  return !unsaved
}

/** The address that this code confirms, or why there is none. The recovery e-mail itself is put back as it was. */
async function confirmed(admin: Admin, user: string, code: string): Promise<{ to: string } | Response> {
  const { data: was, error } = await recoveryOf(admin, user)
  if (error) return refuse(WRONG, 500)
  if (!was?.pending_email) return refuse('The code has expired. Ask for a new one', 400)
  // a newer request has another code, so a code that fits belongs to the address read above
  const { data, error: unread } = await recoveryVerify(admin, user, codeHash(user, code))
  if (unread) return refuse(WRONG, 500)
  const r = data as { ok?: boolean; reason?: string } | null
  if (!r?.ok) return refuse(r?.reason || 'That code is not correct', 400)
  const { error: kept } = await recoveryRestore(admin, user, { email: was.email, verified_at: was.verified_at })
  return kept ? refuse(WRONG, 500) : { to: was.pending_email }
}

/**
 * The Portal Super Admin changes the own sign-in e-mail: {code} confirms the address. Nobody stands above the Super
 * Admin who could do it. The password was checked and the code mailed by /api/account/recovery; the recovery e-mail
 * itself stays as it was.
 */
export async function POST(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Sign in first', 401)
  if (!me.isSuperAdmin) return refuse('Only the Super Admin can change the own sign-in e-mail', 403)
  const code = (await readBody(req, { code: text }, { max: 4_000 })).code.replace(/\s/g, '')
  if (!/^\d{6}$/.test(code)) return refuse('That code is not correct', 400)

  const admin = createAdminClient()
  const address = await confirmed(admin, me.id, code)
  if (address instanceof Response) return address
  return (await moveLogin(admin, me.id, me.email, address.to)) ? NextResponse.json({ ok: true }) : refuse(WRONG, 500)
}

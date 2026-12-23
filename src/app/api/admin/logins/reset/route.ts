import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { refuse } from '@/infra/http/refuse'
import { LEAKED_PASSWORD, leakedPassword, tempPasswordProblem } from '@/shared/lib/password'
import { createAdminClient } from '@/infra/supabase/admin'
import { id, rawText, readBody } from '@/infra/http/input'
import { endSessions, loginToReset, requirePasswordChange } from '@/features/company/api'

/**
 * Reset someone's password to a temporary one typed by the admin; they must choose their own at next sign-in.
 *  - Portal Super Admin and Portal Admins: Logistics Managers.
 *  - A Logistics Manager: Internal Users (stakeholder_user) of their own company.
 * Nobody resets their own password here, and the protected Super Admin account is never reset.
 */
export async function POST(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)
  const { user_id, password } = await readBody(req, { user_id: id, password: rawText })
  const weak = tempPasswordProblem(password)
  if (weak) return refuse(weak, 400)
  if (await leakedPassword(password)) return refuse(LEAKED_PASSWORD, 400)

  const admin = createAdminClient()
  const { data: u } = await loginToReset(admin, user_id)
  if (!u) return refuse('Person not found', 404)
  if (u.id === me.id) return refuse('Change your own password from the sign-in page, not here', 400)
  if (u.is_protected) return refuse('The Super Admin password cannot be reset by others', 403)
  if (u.removed_at) return refuse('This person was removed', 400)

  const allowed =
    (me.isPlatformAdmin && u.portal_role === 'logistics_manager') ||
    (me.portal_role === 'logistics_manager' && u.portal_role === 'stakeholder_user' && u.tenant_id === me.tenant_id)
  if (!allowed)
    return refuse(
      me.isPlatformAdmin
        ? 'Portal admins reset Logistics Manager passwords; the Logistics Manager resets their own internal users'
        : 'You can only reset passwords of internal users in your own organization',
      403,
    )

  const { error } = await admin.auth.admin.updateUserById(u.id, { password })
  if (error) return refuse(error.message, 400)
  // whoever is signed in with the old password is signed out
  const { error: e1 } = await endSessions(admin, u.id)
  const { error: e2 } = await requirePasswordChange(admin, u.id)
  if (e2) return refuse(`Password reset, but could not require a new one: ${e2.message}`, 500)
  if (e1) return refuse(`Password reset, but open sessions were not ended: ${e1.message}`, 500)
  return NextResponse.json({ ok: true, username: u.username, full_name: u.full_name })
}

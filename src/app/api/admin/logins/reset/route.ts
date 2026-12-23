import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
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
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const { user_id, password } = await readBody(req, { user_id: id, password: rawText })
  const weak = tempPasswordProblem(password)
  if (weak) return NextResponse.json({ error: weak }, { status: 400 })
  if (await leakedPassword(password)) return NextResponse.json({ error: LEAKED_PASSWORD }, { status: 400 })

  const admin = createAdminClient()
  const { data: u } = await loginToReset(admin, user_id)
  if (!u) return NextResponse.json({ error: 'Person not found' }, { status: 404 })
  if (u.id === me.id)
    return NextResponse.json({ error: 'Change your own password from the sign-in page, not here' }, { status: 400 })
  if (u.is_protected)
    return NextResponse.json({ error: 'The Super Admin password cannot be reset by others' }, { status: 403 })
  if (u.removed_at) return NextResponse.json({ error: 'This person was removed' }, { status: 400 })

  const allowed =
    (me.isPlatformAdmin && u.portal_role === 'logistics_manager') ||
    (me.portal_role === 'logistics_manager' && u.portal_role === 'stakeholder_user' && u.tenant_id === me.tenant_id)
  if (!allowed)
    return NextResponse.json(
      {
        error: me.isPlatformAdmin
          ? 'Portal admins reset Logistics Manager passwords; the Logistics Manager resets their own internal users'
          : 'You can only reset passwords of internal users in your own organization',
      },
      { status: 403 },
    )

  const { error } = await admin.auth.admin.updateUserById(u.id, { password })
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  // whoever is signed in with the old password is signed out
  const { error: e1 } = await endSessions(admin, u.id)
  const { error: e2 } = await requirePasswordChange(admin, u.id)
  if (e2)
    return NextResponse.json(
      { error: `Password reset, but could not require a new one: ${e2.message}` },
      { status: 500 },
    )
  if (e1)
    return NextResponse.json(
      { error: `Password reset, but open sessions were not ended: ${e1.message}` },
      { status: 500 },
    )
  return NextResponse.json({ ok: true, username: u.username, full_name: u.full_name })
}

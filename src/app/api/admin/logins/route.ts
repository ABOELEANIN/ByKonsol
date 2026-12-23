import type { AnyDb } from '@/infra/supabase/types'
import { NextResponse } from 'next/server'
import type { TablesUpdate } from '@/infra/supabase/database.types'
import { refuse } from '@/infra/http/refuse'
import { getMe, usernameToEmail, type PortalRole } from '@/infra/session/me'
import { createClient } from '@/infra/supabase/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { LEAKED_PASSWORD, leakedPassword, tempPasswordProblem } from '@/shared/lib/password'
import { ROLE_LABELS } from '@/shared/lib/roleLabel'
import { companyRows } from '@/infra/session/companies'
import { id, ifSent, listOf, oneOf, rawText, readBody, text } from '@/infra/http/input'
import {
  canManagePartnerCompany,
  personIdOwner,
  inviteById,
  departmentsOf,
  functionsOf,
  personOf,
  usernameOwner,
  createInvite,
  setInviteLogin,
  deleteInvite,
  clearInviteEmail,
  loginOwner,
  otherUsernameOwner,
  updateLogin,
} from '@/features/company/api'

/**
 * Create a sign-in for a person: either an existing pending invite (invite_id)
 * or a new one (organization_id + full_name + portal_role). The password is typed by
 * the admin creating the login; the user is forced to change it on first sign-in.
 */
const NEW_LOGIN = {
  username: text,
  password: rawText,
  invite_id: id,
  organization_id: id,
  full_name: text,
  portal_role: oneOf(...(Object.keys(ROLE_LABELS) as PortalRole[])),
  manager_id: id,
  function_ids: listOf(id),
  department_ids: listOf(id),
  department_id: id,
  id_type: text,
  id_number: text,
  national_id: text,
  id_country: text,
}
type NewLogin = Awaited<ReturnType<typeof readBody<typeof NEW_LOGIN>>>

/** National ID or passport, with the country that issued it. */
function personId(body: NewLogin) {
  const num = body.id_number || body.national_id
  if (!num) return { national_id: null, passport_number: null, nationality: null }
  const passport = body.id_type === 'PASSPORT'
  return {
    national_id: passport ? null : num,
    passport_number: passport ? num : null,
    nationality: (body.id_country || 'EG').toUpperCase().slice(0, 2),
  }
}

/** One or more departments of the person's company. */
function deptFields(body: NewLogin) {
  const sent = body.department_ids.length ? body.department_ids : [body.department_id]
  const uniq = Array.from(new Set(sent.filter(Boolean)))
  return { department_ids: uniq.length ? uniq : null, department_id: uniq[0] || null }
}

/** Why this ID cannot be used: no country, somebody else has it, or it cannot be looked up now. */
async function idProblem(
  db: AnyDb,
  p: { nationality: string | null; national_id: string | null; passport_number: string | null },
) {
  if (!/^[A-Z]{2}$/.test(p.nationality || ''))
    return refuse('Choose the country that issued the ID (2 letters, e.g. EG)', 400)
  const { data: owner, error } = await personIdOwner(db, {
    p_country: p.nationality,
    p_national_id: p.national_id,
    p_passport: p.passport_number,
  })
  if (error) return refuse(error.message, 400)
  return owner ? refuse(`This ID already belongs to ${owner}`, 409) : null
}

export async function POST(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)

  const body = await readBody(req, NEW_LOGIN)
  const { username, password } = body
  if (!/^[A-Za-z0-9._-]{3,40}$/.test(username))
    return refuse('Username: 3–40 letters, digits, dot, dash or underscore', 400)
  const weak = tempPasswordProblem(password)
  if (weak) return refuse(weak, 400)
  if (await leakedPassword(password)) return refuse(LEAKED_PASSWORD, 400)

  const admin = createAdminClient()
  const supabase = await createClient()

  // Resolve the invite (existing or new)
  type Invite = {
    organization_id: string
    full_name: string
    portal_role: PortalRole
    id?: string
    national_id: string | null
    passport_number: string | null
    nationality: string | null
    department_ids: string[] | null
    department_id: string | null
    manager_id: string | null
    function_ids?: string[] | null
  } & Record<string, unknown>
  let invite: Invite
  let createdInvite = false
  if (body.invite_id) {
    const { data } = await inviteById(admin, body.invite_id)
    if (!data) return refuse('Invite not found', 404)
    if (data.accepted_at) return refuse('This person already has a login', 409)
    invite = data as Invite
  } else {
    const { organization_id, full_name, portal_role } = body
    if (!organization_id || !full_name || !portal_role)
      return refuse('Organization, full name and role are required', 400)
    invite = {
      organization_id,
      full_name,
      ...personId(body),
      portal_role,
      ...deptFields(body),
      manager_id: body.manager_id || null,
    }
  }

  // Permission check
  const role = invite.portal_role as PortalRole
  const { data: company } = await companyRows(admin, [invite.organization_id])
    .select('id, company_type')
    .eq('id', invite.organization_id)
    .maybeSingle()
  if (!company) return refuse('Organization not found', 404)

  let allowed = false
  if (role === 'super_admin') allowed = false
  else if (role === 'portal_admin') allowed = me.isSuperAdmin
  else if ((role as string) === 'logistics_director') allowed = me.isSuperAdmin && company.company_type === 'customer'
  else if (role === 'logistics_manager') allowed = me.isPlatformAdmin && company.company_type === 'customer'
  else if (me.isPlatformAdmin) allowed = true
  else if (me.portal_role === 'stakeholder_admin')
    allowed = role === 'stakeholder_user' && invite.organization_id === me.tenant_id
  else if (me.portal_role === 'logistics_manager') {
    if (invite.organization_id === me.tenant_id) allowed = role === 'stakeholder_user'
    else {
      // A partner-only company this manager approved, and only until it has its own partner admin.
      // A company that runs on the portal itself (a Portal Customer) is never managed from outside.
      const { data: ok } = await canManagePartnerCompany(supabase, { p_company: invite.organization_id })
      allowed = ok === true
    }
  }
  if (!allowed) return refuse('You are not allowed to create this login', 403)

  // The person's ID (country + number) must not belong to someone else
  if (!body.invite_id && (invite.national_id || invite.passport_number)) {
    const taken = await idProblem(supabase, invite)
    if (taken) return taken
  }

  // Departments must belong to the person's company
  if (invite.department_ids?.length) {
    const { data: ok } = await departmentsOf(admin, invite.organization_id, invite.department_ids)
    if ((ok || []).length !== invite.department_ids.length)
      return refuse('A chosen department belongs to another organization', 400)
  }

  // The person's function(s), from the company's Functions list
  if (!body.invite_id) {
    const want = Array.from(new Set(body.function_ids.filter(Boolean)))
    if (want.length) {
      const { data: ok } = await functionsOf(admin, invite.organization_id, want)
      if ((ok || []).length !== want.length) return refuse('A chosen function belongs to another organization', 400)
    }
    invite.function_ids = want.length ? want : null
  }

  // The manager must work in the same company
  if (invite.manager_id) {
    const { data: m } = await personOf(admin, invite.manager_id, invite.organization_id)
    if (!m) return refuse('The manager must work in the same organization', 400)
  }

  // Username must be free
  const { data: taken } = await usernameOwner(admin, username)
  if (taken) return refuse('That username is already in use', 409)

  const email = usernameToEmail(username)
  if (createdInvite === false && !body.invite_id) {
    const { data, error } = await createInvite(admin, { ...invite, email, username, invited_by: me.id })
    if (error) return refuse(error.message, 400)
    invite = data as Invite
    createdInvite = true
  } else {
    const { error } = await setInviteLogin(admin, invite.id ?? '', { email, username })
    if (error) return refuse(error.message, 400)
  }

  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: invite.full_name, username },
  })
  if (authErr || !created?.user) {
    if (createdInvite) await deleteInvite(admin, invite.id ?? '')
    else await clearInviteEmail(admin, invite.id ?? '')
    return refuse(authErr?.message || 'Could not create the login', 400)
  }

  return NextResponse.json({ ok: true, user_id: created.user.id, username })
}

/**
 * Change a person's username and/or role. Portal Super Admin and Portal Admin only.
 * Logistics Managers are changed with "MAKE LM" (it moves ownership), not here.
 */
export async function PATCH(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)
  if (!me.isPlatformAdmin) return refuse('Only a Portal Admin can change usernames and roles', 403)

  const body = await readBody(req, { user_id: id, username: ifSent(text), portal_role: text })
  const admin = createAdminClient()
  const { data: u } = await loginOwner(admin, body.user_id)
  if (!u) return refuse('User not found', 404)
  if (u.is_protected && u.id !== me.id) return refuse('The Super Admin account cannot be changed by other users', 403)

  const patch: TablesUpdate<'users'> = {}

  if (body.username !== undefined && body.username !== (u.username || '')) {
    const username = body.username
    if (!/^[A-Za-z0-9._-]{3,40}$/.test(username))
      return refuse('Username: 3–40 letters, digits, dot, dash or underscore', 400)
    const { data: taken } = await otherUsernameOwner(admin, username, u.id)
    if (taken) return refuse('That username is already in use', 409)
    patch.username = username
    patch.email = usernameToEmail(username)
  }

  if (body.portal_role && body.portal_role !== u.portal_role) {
    const to = body.portal_role as PortalRole
    const { data: company, error: unread } = await companyRows(admin, [u.tenant_id])
      .select('company_type')
      .eq('id', u.tenant_id)
      .maybeSingle()
    if (unread) return refuse(unread.message, 400)
    if (u.is_protected || u.portal_role === 'super_admin' || to === 'super_admin')
      return refuse('The Super Admin role cannot be changed', 403)
    if (u.portal_role === 'logistics_manager' || to === 'logistics_manager')
      return refuse('Use MAKE LM to appoint or replace a Logistics Manager', 400)
    if ((to === 'portal_admin' || u.portal_role === 'portal_admin') && !me.isSuperAdmin)
      return refuse('Only the Super Admin can add or remove Portal Admins', 403)
    const okFor =
      company?.company_type === 'customer'
        ? ['stakeholder_user', 'portal_admin', ...(me.isSuperAdmin ? ['logistics_director'] : [])]
        : ['stakeholder_admin', 'stakeholder_user']
    if (!okFor.includes(to)) return refuse('That role does not fit this organization', 400)
    patch.portal_role = to
    patch.role = to === 'stakeholder_user' ? 'OPERATOR' : 'ADMIN'
  }

  if (Object.keys(patch).length === 0) return NextResponse.json({ ok: true })

  if (patch.email) {
    const { error } = await admin.auth.admin.updateUserById(u.id, {
      email: patch.email,
      email_confirm: true,
      user_metadata: { username: patch.username },
    })
    if (error) return refuse(error.message, 400)
  }
  const { error } = await updateLogin(admin, u.id, patch)
  if (error) {
    if (patch.email && u.username)
      await admin.auth.admin.updateUserById(u.id, { email: usernameToEmail(u.username), email_confirm: true })
    return refuse(error.message, 400)
  }
  return NextResponse.json({ ok: true })
}

import { NextResponse } from 'next/server'
import type { TablesUpdate } from '@/infra/supabase/database.types'
import { getMe, usernameToEmail, type PortalRole } from '@/infra/session/me'
import { createClient } from '@/infra/supabase/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { tempPasswordProblem } from '@/shared/lib/password'
import { companyRows } from '@/infra/session/companies'
import { jsonBody } from '@/infra/http/body'
import {
  canManagePartnerCompany,
  departmentsTable,
  functionsTable,
  personIdOwner,
  portalInvitesTable,
  usersTable,
} from '@/features/company/api'

/**
 * Create a sign-in for a person: either an existing pending invite (invite_id)
 * or a new one (company_id + full_name + portal_role). The password is typed by
 * the admin creating the login; the user is forced to change it on first sign-in.
 */
/** National ID or passport, with the country that issued it. */
type Body = Record<string, unknown>

function personId(body: Body) {
  const num = String(body.id_number ?? body.national_id ?? '').trim()
  if (!num) return { national_id: null, passport_number: null, nationality: null }
  const passport = body.id_type === 'PASSPORT'
  return {
    national_id: passport ? null : num,
    passport_number: passport ? num : null,
    nationality: String(body.id_country || 'EG')
      .trim()
      .toUpperCase()
      .slice(0, 2),
  }
}

/** One or more departments of the person's company. */
function deptFields(body: Body) {
  const ids: string[] = Array.isArray(body.department_ids)
    ? body.department_ids.filter((x): x is string => typeof x === 'string' && !!x)
    : body.department_id
      ? [String(body.department_id)]
      : []
  const uniq = Array.from(new Set(ids))
  return { department_ids: uniq.length ? uniq : null, department_id: uniq[0] || null }
}

export async function POST(req: Request) {
  const me = await getMe()
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const body = await jsonBody(req)
  const username = String(body.username || '').trim()
  const password = String(body.password || '')
  if (!/^[A-Za-z0-9._-]{3,40}$/.test(username))
    return NextResponse.json({ error: 'Username: 3–40 letters, digits, dot, dash or underscore' }, { status: 400 })
  const weak = tempPasswordProblem(password)
  if (weak) return NextResponse.json({ error: weak }, { status: 400 })

  const admin = createAdminClient()
  const supabase = await createClient()

  // Resolve the invite (existing or new)
  type Invite = {
    company_id: string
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
    const { data } = await portalInvitesTable(admin)
      .select('*')
      .eq('id', body.invite_id as string)
      .maybeSingle()
    if (!data) return NextResponse.json({ error: 'Invite not found' }, { status: 404 })
    if (data.accepted_at) return NextResponse.json({ error: 'This person already has a login' }, { status: 409 })
    invite = data as unknown as Invite
  } else {
    invite = {
      company_id: String(body.company_id || ''),
      full_name: String(body.full_name || '').trim(),
      ...personId(body),
      portal_role: body.portal_role as PortalRole,
      ...deptFields(body),
      manager_id: body.manager_id ? String(body.manager_id) : null,
    }
    if (!invite.company_id || !invite.full_name || !invite.portal_role)
      return NextResponse.json({ error: 'Organization, full name and role are required' }, { status: 400 })
  }

  // Permission check
  const role = invite.portal_role as PortalRole
  const { data: company } = await companyRows(admin, [invite.company_id])
    .select('id, company_type')
    .eq('id', invite.company_id)
    .maybeSingle()
  if (!company) return NextResponse.json({ error: 'Organization not found' }, { status: 404 })

  let allowed = false
  if (role === 'super_admin') allowed = false
  else if (role === 'portal_admin') allowed = me.isSuperAdmin
  else if ((role as string) === 'logistics_director') allowed = me.isSuperAdmin && company.company_type === 'client'
  else if (role === 'logistics_manager') allowed = me.isPlatformAdmin && company.company_type === 'client'
  else if (me.isPlatformAdmin) allowed = true
  else if (me.portal_role === 'stakeholder_admin')
    allowed = role === 'stakeholder_user' && invite.company_id === me.tenant_id
  else if (me.portal_role === 'logistics_manager') {
    if (invite.company_id === me.tenant_id) allowed = role === 'stakeholder_user'
    else {
      // A partner-only company this manager approved, and only until it has its own partner admin.
      // A company that runs on the portal itself (a client) is never managed from outside.
      const { data: ok } = await canManagePartnerCompany(supabase, { p_company: invite.company_id })
      allowed = ok === true
    }
  }
  if (!allowed) return NextResponse.json({ error: 'You are not allowed to create this login' }, { status: 403 })

  // The person's ID (country + number) must not belong to someone else
  if (!body.invite_id && (invite.national_id || invite.passport_number)) {
    if (!/^[A-Z]{2}$/.test(invite.nationality || ''))
      return NextResponse.json({ error: 'Choose the country that issued the ID (2 letters, e.g. EG)' }, { status: 400 })
    const { data: owner } = await personIdOwner(supabase, {
      p_country: invite.nationality,
      p_national_id: invite.national_id,
      p_passport: invite.passport_number,
    })
    if (owner) return NextResponse.json({ error: `This ID already belongs to ${owner}` }, { status: 409 })
  }

  // Departments must belong to the person's company
  if (invite.department_ids?.length) {
    const { data: ok } = await departmentsTable(admin)
      .select('id')
      .eq('company_id', invite.company_id)
      .in('id', invite.department_ids)
    if ((ok || []).length !== invite.department_ids.length)
      return NextResponse.json({ error: 'A chosen department belongs to another organization' }, { status: 400 })
  }

  // The person's function(s), from the company's Functions list
  if (!body.invite_id) {
    const want: string[] = Array.isArray(body.function_ids)
      ? Array.from(new Set(body.function_ids.filter((x): x is string => typeof x === 'string' && !!x)))
      : []
    if (want.length) {
      const { data: ok } = await functionsTable(admin).select('id').eq('company_id', invite.company_id).in('id', want)
      if ((ok || []).length !== want.length)
        return NextResponse.json({ error: 'A chosen function belongs to another organization' }, { status: 400 })
    }
    invite.function_ids = want.length ? want : null
  }

  // The manager must work in the same company
  if (invite.manager_id) {
    const { data: m } = await usersTable(admin)
      .select('id')
      .eq('id', invite.manager_id)
      .eq('tenant_id', invite.company_id)
      .maybeSingle()
    if (!m) return NextResponse.json({ error: 'The manager must work in the same organization' }, { status: 400 })
  }

  // Username must be free
  const { data: taken } = await usersTable(admin).select('id').eq('username', username).maybeSingle()
  if (taken) return NextResponse.json({ error: 'That username is already in use' }, { status: 409 })

  const email = usernameToEmail(username)
  if (createdInvite === false && !body.invite_id) {
    const { data, error } = await portalInvitesTable(admin)
      .insert({ ...invite, email, username, invited_by: me.id })
      .select('*')
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    invite = data as unknown as Invite
    createdInvite = true
  } else {
    const { error } = await portalInvitesTable(admin)
      .update({ email, username })
      .eq('id', invite.id ?? '')
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  }

  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: invite.full_name, username },
  })
  if (authErr || !created?.user) {
    if (createdInvite)
      await portalInvitesTable(admin)
        .delete()
        .eq('id', invite.id ?? '')
    else
      await portalInvitesTable(admin)
        .update({ email: null })
        .eq('id', invite.id ?? '')
    return NextResponse.json({ error: authErr?.message || 'Could not create the login' }, { status: 400 })
  }

  return NextResponse.json({ ok: true, user_id: created.user.id, username })
}

/**
 * Change a person's username and/or role. Portal Super Admin and Portal Admin only.
 * Logistics Managers are changed with "MAKE LM" (it moves ownership), not here.
 */
export async function PATCH(req: Request) {
  const me = await getMe()
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!me.isPlatformAdmin)
    return NextResponse.json({ error: 'Only a Portal Admin can change usernames and roles' }, { status: 403 })

  const body = await jsonBody(req)
  const admin = createAdminClient()
  const { data: u } = await usersTable(admin)
    .select('id, tenant_id, username, portal_role, is_protected')
    .eq('id', body.user_id as string)
    .maybeSingle()
  if (!u) return NextResponse.json({ error: 'User not found' }, { status: 404 })
  if (u.is_protected && u.id !== me.id)
    return NextResponse.json({ error: 'The Super Admin account cannot be changed by other users' }, { status: 403 })

  const patch: TablesUpdate<'users'> = {}

  if (body.username !== undefined && String(body.username).trim() !== (u.username || '')) {
    const username = String(body.username).trim()
    if (!/^[A-Za-z0-9._-]{3,40}$/.test(username))
      return NextResponse.json({ error: 'Username: 3–40 letters, digits, dot, dash or underscore' }, { status: 400 })
    const { data: taken } = await usersTable(admin)
      .select('id')
      .ilike('username', username)
      .neq('id', u.id)
      .maybeSingle()
    if (taken) return NextResponse.json({ error: 'That username is already in use' }, { status: 409 })
    patch.username = username
    patch.email = usernameToEmail(username)
  }

  if (body.portal_role && body.portal_role !== u.portal_role) {
    const to = body.portal_role as PortalRole
    const { data: company } = await companyRows(admin, [u.tenant_id])
      .select('company_type')
      .eq('id', u.tenant_id)
      .maybeSingle()
    if (u.is_protected || u.portal_role === 'super_admin' || to === 'super_admin')
      return NextResponse.json({ error: 'The Super Admin role cannot be changed' }, { status: 403 })
    if (u.portal_role === 'logistics_manager' || to === 'logistics_manager')
      return NextResponse.json({ error: 'Use MAKE LM to appoint or replace a Logistics Manager' }, { status: 400 })
    if ((to === 'portal_admin' || u.portal_role === 'portal_admin') && !me.isSuperAdmin)
      return NextResponse.json({ error: 'Only the Super Admin can add or remove Portal Admins' }, { status: 403 })
    const okFor =
      company?.company_type === 'client'
        ? ['stakeholder_user', 'portal_admin', ...(me.isSuperAdmin ? ['logistics_director'] : [])]
        : ['stakeholder_admin', 'stakeholder_user']
    if (!okFor.includes(to))
      return NextResponse.json({ error: 'That role does not fit this organization' }, { status: 400 })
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
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  }
  const { error } = await usersTable(admin).update(patch).eq('id', u.id)
  if (error) {
    if (patch.email && u.username)
      await admin.auth.admin.updateUserById(u.id, { email: usernameToEmail(u.username), email_confirm: true })
    return NextResponse.json({ error: error.message }, { status: 400 })
  }
  return NextResponse.json({ ok: true })
}

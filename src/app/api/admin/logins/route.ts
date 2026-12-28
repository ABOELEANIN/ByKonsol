import type { AnyDb } from '@/infra/supabase/types'
import { NextResponse } from 'next/server'
import type { TablesUpdate } from '@/infra/supabase/database.types'
import { refuse } from '@/infra/http/refuse'
import { getMe, usernameToEmail, type PortalRole } from '@/infra/session/me'
import { createClient } from '@/infra/supabase/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { LEAKED_PASSWORD, leakedPassword, tempPasswordProblem } from '@/shared/lib/password'
import { recordOf } from '@/shared/lib/answers'
import { ROLE_LABELS } from '@/shared/lib/roleLabel'
import { companyRows } from '@/infra/session/companies'
import { id, ifSent, listOf, oneOf, rawText, readBody, text } from '@/infra/http/input'
import { isEmail, isPortalAddress } from '@/features/signup/server'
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

const USERNAME = /^[A-Za-z0-9._-]{3,40}$/
const BAD_USERNAME = 'Username: 3–40 letters, digits, dot, dash or underscore'
const BAD_USERNAME_OR_MAIL = 'Username: 3–40 letters, digits, dot, dash or underscore, or an e-mail address'

/** What is wrong with a username, or null. A real e-mail address too, but only from a portal admin: with it the account belongs to
 *  who reads that mailbox (new password, sign-in with Google), so nobody else may take the address of another person. */
function nameProblem(username: string, me: Maker) {
  if (USERNAME.test(username)) return null
  if (!me.isPlatformAdmin) return BAD_USERNAME
  return isEmail(username) && !isPortalAddress(username) ? null : BAD_USERNAME_OR_MAIL
}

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

/** The person the login is for: a waiting invite, or a new one made from what was typed. */
async function invited(admin: AnyDb, body: NewLogin): Promise<Invite | Response> {
  if (body.invite_id) {
    const { data } = await inviteById(admin, body.invite_id)
    if (!data) return refuse('Invite not found', 404)
    return data.accepted_at ? refuse('This person already has a login', 409) : (data as Invite)
  }
  const { organization_id, full_name, portal_role } = body
  if (!organization_id || !full_name || !portal_role)
    return refuse('Organization, full name and role are required', 400)
  return {
    organization_id,
    full_name,
    ...personId(body),
    portal_role,
    ...deptFields(body),
    manager_id: body.manager_id || null,
  }
}

type Maker = NonNullable<Awaited<ReturnType<typeof getMe>>>

/** Roles only the portal itself gives out. Undefined for the other roles. */
function portalGives(me: Maker, role: string, isCustomer: boolean) {
  const gives: Record<string, boolean> = {
    super_admin: false,
    portal_admin: me.isSuperAdmin,
    logistics_director: me.isSuperAdmin && isCustomer,
    logistics_manager: me.isPlatformAdmin && isCustomer,
  }
  return Object.hasOwn(gives, role) ? gives[role] : undefined
}

/** May this person make a login with this role in this organization? */
async function mayCreate(supabase: AnyDb, me: Maker, invite: Invite, isCustomer: boolean) {
  const role = invite.portal_role
  const given = portalGives(me, role, isCustomer)
  if (given !== undefined) return given
  if (me.isPlatformAdmin) return true
  const ownUser = role === 'stakeholder_user' && invite.organization_id === me.tenant_id
  if (me.portal_role === 'stakeholder_admin') return ownUser
  if (me.portal_role !== 'logistics_manager') return false
  if (invite.organization_id === me.tenant_id) return ownUser
  // A partner-only company this manager approved, and only until it has its own partner admin.
  // A company that runs on the portal itself (a Portal Customer) is never managed from outside.
  const { data: ok } = await canManagePartnerCompany(supabase, { p_company: invite.organization_id })
  return ok === true
}

const NO_ANSWER = () => refuse('Something went wrong. Please try again.', 503)
type Answer = PromiseLike<{ data: unknown; error?: unknown }>
/** Refuses with `why` when one of the chosen ones is not among those of the organization. */
async function foreign(ids: string[] | null | undefined, own: (ids: string[]) => Answer, why: string) {
  if (!ids?.length) return null
  const { data, error } = await own(ids)
  if (error) return NO_ANSWER()
  return ((data as unknown[] | null) || []).length === ids.length ? null : refuse(why, 400)
}

/** Why the person cannot be entered like this: departments, functions and manager must be of their own organization. */
async function placeProblem(admin: AnyDb, invite: Invite) {
  const { organization_id, department_ids, manager_id } = invite
  // the functions of a waiting invite were looked at when it was made
  const function_ids = invite.id ? null : invite.function_ids
  const department = await foreign(
    department_ids,
    ids => departmentsOf(admin, organization_id, ids),
    'A chosen department belongs to another organization',
  )
  if (department) return department
  const fn = await foreign(
    function_ids,
    ids => functionsOf(admin, organization_id, ids),
    'A chosen function belongs to another organization',
  )
  if (fn || !manager_id) return fn
  const { data: m, error } = await personOf(admin, manager_id, organization_id)
  if (error) return NO_ANSWER()
  return m ? null : refuse('The manager must work in the same organization', 400)
}

// writes the username to the invite; a new one comes back as the database wrote it
async function keepInvite(
  admin: ReturnType<typeof createAdminClient>,
  invite: Invite,
  { email, username, invited_by }: { email: string; username: string; invited_by: string },
) {
  if (invite.id) {
    const { error } = await setInviteLogin(admin, invite.id, { email, username })
    return { error, row: invite }
  }
  const { data, error } = await createInvite(admin, { ...invite, email, username, invited_by })
  return { error, row: recordOf<Invite>(data) ?? invite }
}

/** Makes the login. When that fails, the invite is put back as it was. */
async function createLogin(
  admin: ReturnType<typeof createAdminClient>,
  invite: Invite,
  login: { username: string; password: string; invited_by: string },
) {
  const { username, password, invited_by } = login
  const email = usernameToEmail(username)
  const isNew = !invite.id
  const kept = await keepInvite(admin, invite, { email, username, invited_by })
  if (kept.error) return refuse(kept.error.message, 400)
  const { row } = kept
  const inviteId = row.id ?? ''

  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: row.full_name, username },
  })
  if (error || !created?.user) {
    await (isNew ? deleteInvite(admin, inviteId) : clearInviteEmail(admin, inviteId))
    return refuse(error?.message || 'Could not create the login', 400)
  }
  return NextResponse.json({ ok: true, user_id: created.user.id, username })
}

/** Why this username and password cannot be given out. */
async function wordProblem(username: string, password: string, me: Maker) {
  const weak = nameProblem(username, me) ?? tempPasswordProblem(password)
  if (weak) return refuse(weak, 400)
  return (await leakedPassword(password)) ? refuse(LEAKED_PASSWORD, 400) : null
}

// why this person may not get a login here, null when they may
async function inviteProblem(
  admin: ReturnType<typeof createAdminClient>,
  supabase: Awaited<ReturnType<typeof createClient>>,
  me: Maker,
  invite: Invite,
  isNew: boolean,
) {
  const { data: company } = await companyRows(admin, [invite.organization_id])
    .select('id, company_type')
    .eq('id', invite.organization_id)
    .maybeSingle()
  if (!company) return refuse('Organization not found', 404)
  if (!(await mayCreate(supabase, me, invite, company.company_type === 'customer')))
    return refuse('You are not allowed to create this login', 403)
  // The ID of a new person (country + number) must not belong to someone else
  const taken = isNew && (invite.national_id || invite.passport_number) && (await idProblem(supabase, invite))
  return taken || placeProblem(admin, invite)
}

export async function POST(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)

  const body = await readBody(req, NEW_LOGIN)
  const { username, password } = body
  const words = await wordProblem(username, password, me)
  if (words) return words

  const admin = createAdminClient()
  const supabase = await createClient()
  const invite = await invited(admin, body)
  if (invite instanceof Response) return invite

  if (!body.invite_id) {
    // The person's function(s), from the company's Functions list
    const want = Array.from(new Set(body.function_ids.filter(Boolean)))
    invite.function_ids = want.length ? want : null
  }
  const problem = await inviteProblem(admin, supabase, me, invite, !body.invite_id)
  if (problem) return problem

  const { data: taken } = await usernameOwner(admin, username)
  if (taken) return refuse('That username is already in use', 409)
  return createLogin(admin, invite, { username, password, invited_by: me.id })
}

type Login = NonNullable<Awaited<ReturnType<typeof loginOwner>>['data']>

const rolesAtCustomer = (me: Maker) =>
  me.isSuperAdmin ? ['stakeholder_user', 'portal_admin', 'logistics_director'] : ['stakeholder_user', 'portal_admin']

/** Why this person cannot be given that role, or null when it is allowed. */
async function roleProblem(admin: AnyDb, me: Maker, u: Login, to: PortalRole) {
  const { data: company, error: unread } = await companyRows(admin, [u.tenant_id])
    .select('company_type')
    .eq('id', u.tenant_id)
    .maybeSingle()
  if (unread) return refuse(unread.message, 400)
  const either = [u.portal_role, to]
  if (u.is_protected || either.includes('super_admin')) return refuse('The Super Admin role cannot be changed', 403)
  if (either.includes('logistics_manager')) return refuse('Use MAKE LM to appoint or replace a Logistics Manager', 400)
  if (either.includes('portal_admin') && !me.isSuperAdmin)
    return refuse('Only the Super Admin can add or remove Portal Admins', 403)
  const okFor = company?.company_type === 'customer' ? rolesAtCustomer(me) : ['stakeholder_admin', 'stakeholder_user']
  return okFor.includes(to) ? null : refuse('That role does not fit this organization', 400)
}

/** Writes the change. The sign-in address is changed first, and put back when the person's row refuses. */
async function saveLogin(admin: ReturnType<typeof createAdminClient>, u: Login, patch: TablesUpdate<'users'>) {
  if (patch.email) {
    const { error } = await admin.auth.admin.updateUserById(u.id, {
      email: patch.email,
      email_confirm: true,
      user_metadata: { username: patch.username },
    })
    if (error) return refuse(error.message, 400)
  }
  const { error } = await updateLogin(admin, u.id, patch)
  if (!error) return NextResponse.json({ ok: true })
  if (patch.email && u.username)
    await admin.auth.admin.updateUserById(u.id, { email: usernameToEmail(u.username), email_confirm: true })
  return refuse(error.message, 400)
}

// what is wrong with a new username, null when it can be taken
async function usernameProblem(admin: ReturnType<typeof createAdminClient>, me: Maker, username: string, id: string) {
  const bad = nameProblem(username, me)
  if (bad) return refuse(bad, 400)
  const { data: taken } = await otherUsernameOwner(admin, username, id)
  return taken ? refuse('That username is already in use', 409) : null
}

// what changes at the person, or why it may not
async function patchFor(
  admin: ReturnType<typeof createAdminClient>,
  me: Maker,
  u: Login,
  username: string | undefined,
  to: PortalRole,
) {
  const patch: TablesUpdate<'users'> = {}
  if (username !== undefined && username !== (u.username || '')) {
    const problem = await usernameProblem(admin, me, username, u.id)
    if (problem) return problem
    patch.username = username
    patch.email = usernameToEmail(username)
  }
  if (to && to !== u.portal_role) {
    const problem = await roleProblem(admin, me, u, to)
    if (problem) return problem
    patch.portal_role = to
    patch.role = to === 'stakeholder_user' ? 'OPERATOR' : 'ADMIN'
  }
  return patch
}

/**
 * Change a person's username and/or role. Portal Super Admin and Portal Admin only.
 * Logistics Managers are changed with "MAKE LM" (it moves ownership), not here.
 */
export async function PATCH(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)
  if (!me.isPlatformAdmin) return refuse('Only a Portal Admin can change usernames and roles', 403)

  const { user_id, username, portal_role } = await readBody(req, {
    user_id: id,
    username: ifSent(text),
    portal_role: text,
  })
  const admin = createAdminClient()
  const { data: u } = await loginOwner(admin, user_id)
  if (!u) return refuse('User not found', 404)
  if (u.is_protected && u.id !== me.id) return refuse('The Super Admin account cannot be changed by other users', 403)

  const patch = await patchFor(admin, me, u, username, portal_role as PortalRole)
  if (patch instanceof Response) return patch
  return Object.keys(patch).length ? saveLogin(admin, u, patch) : NextResponse.json({ ok: true })
}

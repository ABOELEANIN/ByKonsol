// Database functions the Users & logins admin API routes call (server side, any Supabase client).
// Routes call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { AnyDb, RpcArgs } from '@/infra/supabase/types'
import type { TablesInsert, TablesUpdate } from '@/infra/supabase/database.types'

/** public.fn_can_manage_partner_company */
export const canManagePartnerCompany = (db: AnyDb, args: RpcArgs<'fn_can_manage_partner_company'>) =>
  db.rpc('fn_can_manage_partner_company', args)

/** public.fn_person_id_owner */
export const personIdOwner = (db: AnyDb, args: RpcArgs<'fn_person_id_owner'>) => db.rpc('fn_person_id_owner', args)

// Tables and storage buckets the Users & logins admin API routes read and write. A route starts its query
// from one of these instead of .from() / .storage (docs/adr/0006-data-access.md).
const departmentsTable = (db: AnyDb) => db.from('departments')
const functionsTable = (db: AnyDb) => db.from('functions')
const portalInvitesTable = (db: AnyDb) => db.from('portal_invites')
const usersTable = (db: AnyDb) => db.from('users')

// Reads and changes that one route or screen needs, each under its own name.
/** The person whose password an admin resets */
export const loginToReset = (db: AnyDb, id: string) =>
  usersTable(db)
    .select('id, full_name, username, tenant_id, portal_role, is_protected, is_active, removed_at')
    .eq('id', id)
    .maybeSingle()

/** The next sign-in asks for a new password */
export const requirePasswordChange = (db: AnyDb, id: string) =>
  usersTable(db).update({ must_change_password: true }).eq('id', id)

export const inviteById = (db: AnyDb, id: string) => portalInvitesTable(db).select('*').eq('id', id).maybeSingle()

/** Those of these departments that belong to the organization */
export const departmentsOf = (db: AnyDb, company: string, ids: string[]) =>
  departmentsTable(db).select('id').eq('organization_id', company).in('id', ids)

/** Those of these functions that belong to the organization */
export const functionsOf = (db: AnyDb, company: string, ids: string[]) =>
  functionsTable(db).select('id').eq('organization_id', company).in('id', ids)

/** The person, when they belong to the organization */
export const personOf = (db: AnyDb, id: string, company: string) =>
  usersTable(db).select('id').eq('id', id).eq('tenant_id', company).maybeSingle()

/** Who has this user name already */
export const usernameOwner = (db: AnyDb, username: string) =>
  usersTable(db).select('id').eq('username', username).maybeSingle()

export const createInvite = (db: AnyDb, row: TablesInsert<'portal_invites'>) =>
  portalInvitesTable(db).insert(row).select('*').single()

export const setInviteLogin = (db: AnyDb, id: string, login: { email: string; username: string }) =>
  portalInvitesTable(db).update(login).eq('id', id)

export const deleteInvite = (db: AnyDb, id: string) => portalInvitesTable(db).delete().eq('id', id)

export const clearInviteEmail = (db: AnyDb, id: string) => portalInvitesTable(db).update({ email: null }).eq('id', id)

/** The person whose user name or rights an admin changes */
export const loginOwner = (db: AnyDb, id: string) =>
  usersTable(db).select('id, tenant_id, username, portal_role, is_protected').eq('id', id).maybeSingle()

/** Somebody else with this user name, in capital or small letters */
export const otherUsernameOwner = (db: AnyDb, username: string, id: string) =>
  usersTable(db).select('id').ilike('username', username).neq('id', id).maybeSingle()

export const updateLogin = (db: AnyDb, id: string, patch: TablesUpdate<'users'>) =>
  usersTable(db).update(patch).eq('id', id)

/** public.fn__session_end_all: signs a person out everywhere (service role only) */
export const endSessions = (db: AnyDb, id: string) =>
  db.rpc('fn__session_end_all', { p_user: id, p_reason: 'password_reset' })

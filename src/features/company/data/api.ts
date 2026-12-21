// Database functions the Users & logins admin API routes call (server side, any Supabase client).
// Routes call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { AnyDb, RpcArgs } from '@/infra/supabase/types'

/** public.fn_can_manage_partner_company */
export const canManagePartnerCompany = (db: AnyDb, args: RpcArgs<'fn_can_manage_partner_company'>) =>
  db.rpc('fn_can_manage_partner_company', args)

/** public.fn_person_id_owner */
export const personIdOwner = (db: AnyDb, args: RpcArgs<'fn_person_id_owner'>) => db.rpc('fn_person_id_owner', args)

// Tables and storage buckets the Users & logins admin API routes read and write. A route starts its query
// from one of these instead of .from() / .storage (docs/adr/0006-data-access.md).
export const departmentsTable = (db: AnyDb) => db.from('departments')
export const functionsTable = (db: AnyDb) => db.from('functions')
export const portalInvitesTable = (db: AnyDb) => db.from('portal_invites')
export const usersTable = (db: AnyDb) => db.from('users')

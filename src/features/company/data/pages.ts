// Reads the Users & logins page (server component) makes before it renders.
// Pages call these instead of .from() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db } from '@/infra/supabase/types'

/** Every portal user, by name (public.users). */
export const allUsers = (db: Db) =>
  db
    .from('users')
    .select(
      'id, full_name, username, email, tenant_id, portal_role, is_active, is_protected, must_change_password, removed_at, department_id',
    )
    .order('full_name')

/** Invitations not yet accepted (public.portal_invites). */
export const openInvites = (db: Db) =>
  db
    .from('portal_invites')
    .select('id, full_name, organization_id, portal_role, email, username')
    .is('accepted_at', null)
    .order('full_name')

/** Department names (public.departments). */
export const departmentNames = (db: Db) => db.from('departments').select('id, name')

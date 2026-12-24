// Reads for My Portal and the step form. Components call these instead of .from()
// (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db } from '@/infra/supabase/types'

/** Master Data lists a lookup field can point at. */
export const lookupLists = (db: Db) =>
  db.from('mdx_tables').select('code,title,grp,cols,key_cols,access').order('position')

/** The other tables of the app a lookup field can point at: orders, shipments, invoices, users ... */
export const lookupAppTables = (db: Db) => db.rpc('fn_app_tables', {})

/** My newest 15 notifications of the last 14 days. */
export const recentNotifications = (db: Db) =>
  db
    .from('workflow_notifications')
    .select('id,title,message,created_at,shipment_id,link_ss,link_page,user_ids')
    .gte('created_at', new Date(Date.now() - 14 * 86400000).toISOString())
    .order('created_at', { ascending: false })
    .limit(15)

/** Active managers and partner users (the "view as" picker), by name. */
export const queueUsers = (db: Db) =>
  db
    .from('users')
    .select('id,full_name,portal_role,tenant_id')
    .in('portal_role', ['logistics_manager', 'stakeholder_admin', 'stakeholder_user'])
    .eq('is_active', true)
    .order('full_name')

export const userCompanyRole = (db: Db, userId: string) =>
  db.from('users').select('tenant_id,portal_role').eq('id', userId).maybeSingle()
export const companyDepartmentNames = (db: Db, companyId: string) =>
  db.from('departments').select('id,name').eq('organization_id', companyId).order('name')
export const userDepartmentNames = (db: Db, userId: string) =>
  db.from('user_departments').select('department_id, departments(name)').eq('user_id', userId)

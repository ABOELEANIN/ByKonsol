import type { AnyDb } from '@/infra/supabase/types'

// Tables and storage buckets the global search API routes read and write. A route starts its query
// from one of these instead of .from() / .storage (docs/adr/0006-data-access.md).
export const departmentsTable = (db: AnyDb) => db.from('departments')
export const emailThreadsTable = (db: AnyDb) => db.from('email_threads')
export const mdxRowsTable = (db: AnyDb) => db.from('mdx_rows')
export const mdxTablesTable = (db: AnyDb) => db.from('mdx_tables')
export const portalInvitesTable = (db: AnyDb) => db.from('portal_invites')
export const purchaseOrdersTable = (db: AnyDb) => db.from('purchase_orders')
export const salesOrdersTable = (db: AnyDb) => db.from('sales_orders')
export const shipmentsTable = (db: AnyDb) => db.from('shipments')
export const templatesTable = (db: AnyDb) => db.from('templates')
export const usersTable = (db: AnyDb) => db.from('users')

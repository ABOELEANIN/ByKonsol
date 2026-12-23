import type { AnyDb } from '@/infra/supabase/types'

// Tables and storage buckets the global search API routes read and write. A route starts its query
// from one of these instead of .from() / .storage (docs/adr/0006-data-access.md).
const departmentsTable = (db: AnyDb) => db.from('departments')
const emailThreadsTable = (db: AnyDb) => db.from('email_threads')
const mdxRowsTable = (db: AnyDb) => db.from('mdx_rows')
const mdxTablesTable = (db: AnyDb) => db.from('mdx_tables')
const portalInvitesTable = (db: AnyDb) => db.from('portal_invites')
const purchaseOrdersTable = (db: AnyDb) => db.from('purchase_orders')
const salesOrdersTable = (db: AnyDb) => db.from('sales_orders')
const shipmentsTable = (db: AnyDb) => db.from('shipments')
const templatesTable = (db: AnyDb) => db.from('templates')
const usersTable = (db: AnyDb) => db.from('users')

// Reads and changes that one route or screen needs, each under its own name.
/** The master data lists the search looks into */
export const listIds = (db: AnyDb) => mdxTablesTable(db).select('id,code').in('code', ['ITM', 'LOC', 'PRT'])

export const findListRows = (db: AnyDb, table: string, match: string, max: number) =>
  mdxRowsTable(db).select('row_key,data,tenant_id').eq('table_id', table).or(match).limit(max)

export const findPeople = (db: AnyDb, match: string, max: number) =>
  usersTable(db).select('id,full_name,username,email,portal_role,tenant_id,removed_at').or(match).limit(max)

/** People who were invited and have not signed in yet */
export const findInvites = (db: AnyDb, like: string, max: number) =>
  portalInvitesTable(db)
    .select('id,full_name,organization_id,portal_role')
    .is('accepted_at', null)
    .ilike('full_name', like)
    .limit(max)

export const findShipments = (db: AnyDb, match: string, max: number) =>
  shipmentsTable(db).select('id,reference,description,status,tenant_id').or(match).limit(max)

export const findTemplates = (db: AnyDb, match: string, max: number) =>
  templatesTable(db).select('id,name,description').or(match).limit(max)

export const findDepartments = (db: AnyDb, like: string, max: number) =>
  departmentsTable(db).select('id,name,organization_id').ilike('name', like).limit(max)

export const findEmails = (db: AnyDb, match: string, max: number) =>
  emailThreadsTable(db)
    .select('id,subject,from_address')
    .or(match)
    .order('last_message_at', { ascending: false })
    .limit(max)

export const findPurchaseOrders = (db: AnyDb, like: string, max: number) =>
  purchaseOrdersTable(db)
    .select('id,order_no,order_date,tenant_id,party_organization_id')
    .ilike('order_no', like)
    .limit(max)

export const findSalesOrders = (db: AnyDb, like: string, max: number) =>
  salesOrdersTable(db)
    .select('id,order_no,order_date,tenant_id,party_organization_id')
    .ilike('order_no', like)
    .limit(max)

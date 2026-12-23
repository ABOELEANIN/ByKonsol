// Master data tables (public.mdx_tables) and rows (public.mdx_rows), and department names for the access
// picker. Components call these instead of .from() (docs/adr/0006-data-access.md). Each returns the query
// unchanged, so a caller may add .select().single().
import type { Json, TablesInsert, TablesUpdate } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

type RowJson = Record<string, Json | undefined>

export const allMdxTables = (db: Db) => db.from('mdx_tables').select('*').order('position').order('code')
export const insertMasterList = (db: Db, row: TablesInsert<'mdx_tables'>) => db.from('mdx_tables').insert(row)
export const updateMasterList = (db: Db, id: string, patch: TablesUpdate<'mdx_tables'>) =>
  db.from('mdx_tables').update(patch).eq('id', id)
export const deleteMasterList = (db: Db, id: string) => db.from('mdx_tables').delete().eq('id', id).select('id')

/** One row of a master data table, by company and key (or nothing). */
export const findMdxRow = (db: Db, tableId: string, tenantId: string, rowKey: string) =>
  db
    .from('mdx_rows')
    .select('row_key')
    .eq('table_id', tableId)
    .eq('tenant_id', tenantId)
    .eq('row_key', rowKey)
    .maybeSingle()
/** Gives back nothing when the row is gone already, or is not this person's to delete. */
export const deleteMdxRow = (db: Db, tableId: string, tenantId: string, rowKey: string) =>
  db.from('mdx_rows').delete().eq('table_id', tableId).eq('tenant_id', tenantId).eq('row_key', rowKey).select('row_key')

/** A row whose key changed: the database moves it in one step. Gives back nothing when the old row is gone. */
export const moveMdxRow = (
  db: Db,
  from: { table: string; tenant: string; key: string },
  to: { row_key: string; data: RowJson; assigned_tenants: string[]; assigned_departments: string[] },
) =>
  db
    .from('mdx_rows')
    .update({ ...to, updated_by: null }) // empty: the database writes who is signed in
    .eq('table_id', from.table)
    .eq('tenant_id', from.tenant)
    .eq('row_key', from.key)
    .select('row_key')

export const departmentNames = (db: Db, companyId: string) =>
  db.from('departments').select('id, name').eq('organization_id', companyId).order('name')

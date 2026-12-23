// Master data tables (public.mdx_tables) and rows (public.mdx_rows), and department names for the access
// picker. Components call these instead of .from() (docs/adr/0006-data-access.md). Each returns the query
// unchanged, so a caller may add .select().single().
import type { TablesInsert, TablesUpdate } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

export const allMdxTables = (db: Db) => db.from('mdx_tables').select('*').order('position').order('code')
export const insertMasterList = (db: Db, row: TablesInsert<'mdx_tables'>) => db.from('mdx_tables').insert(row)
export const updateMasterList = (db: Db, id: string, patch: TablesUpdate<'mdx_tables'>) =>
  db.from('mdx_tables').update(patch).eq('id', id)
export const deleteMasterList = (db: Db, id: string) => db.from('mdx_tables').delete().eq('id', id)

/** One row of a master data table, by company and key (or nothing). */
export const findMdxRow = (db: Db, tableId: string, tenantId: string, rowKey: string) =>
  db
    .from('mdx_rows')
    .select('row_key')
    .eq('table_id', tableId)
    .eq('tenant_id', tenantId)
    .eq('row_key', rowKey)
    .maybeSingle()
export const deleteMdxRow = (db: Db, tableId: string, tenantId: string, rowKey: string) =>
  db.from('mdx_rows').delete().eq('table_id', tableId).eq('tenant_id', tenantId).eq('row_key', rowKey)

export const departmentNames = (db: Db, companyId: string) =>
  db.from('departments').select('id, name').eq('company_id', companyId).order('name')

// Rows of public.system_tools and public.session_limits. Components call these instead of .from()
// (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { TablesInsert, TablesUpdate } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

export const sessionLimits = (db: Db) => db.from('session_limits').select('*').eq('id', 1).maybeSingle()

export const systemTools = (db: Db) => db.from('system_tools').select('*').order('sort').order('name')
export const insertSystemTool = (db: Db, row: TablesInsert<'system_tools'>) => db.from('system_tools').insert(row)
export const updateSystemTool = (db: Db, id: string, patch: TablesUpdate<'system_tools'>) =>
  db.from('system_tools').update(patch).eq('id', id).select('id')
export const deleteSystemTool = (db: Db, id: string) => db.from('system_tools').delete().eq('id', id).select('id')

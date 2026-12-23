// Row changes on public.departments and public.users. Components call these instead of .from()
// (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { TablesInsert, TablesUpdate } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

// public.departments
export const insertDepartment = (db: Db, row: TablesInsert<'departments'>) => db.from('departments').insert(row)
export const updateDepartment = (db: Db, id: string, patch: TablesUpdate<'departments'>) =>
  db.from('departments').update(patch).eq('id', id).select('id')
export const deleteDepartment = (db: Db, id: string) => db.from('departments').delete().eq('id', id).select('id')

// public.users
export const setUserActive = (db: Db, id: string, isActive: boolean) =>
  db.from('users').update({ is_active: isActive }).eq('id', id).select('id')

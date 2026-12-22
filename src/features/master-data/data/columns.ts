// Company-specific columns (public.organization_columns): read the list, and the column editor's functions.
// Components call these instead of .from()/.rpc() (docs/adr/0006-data-access.md).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** Active company columns, optionally for one company and one target table, in display order. */
export const companyColumns = (db: Db, tenant?: string | null, target?: string) => {
  let q = db
    .from('organization_columns')
    .select('id,target,col_key,label,col_type,options,is_required,position')
    .eq('archived', false)
  if (tenant) q = q.eq('tenant_id', tenant)
  if (target) q = q.eq('target', target)
  return q.order('position').order('label')
}

/** public.fn_table_columns */
export const tableColumns = (db: Db, args: RpcArgs<'fn_table_columns'>) => db.rpc('fn_table_columns', args)

/** public.fn_table_column_save */
export const tableColumnSave = (db: Db, args: RpcArgs<'fn_table_column_save'>) => db.rpc('fn_table_column_save', args)

/** public.fn_table_column_remove */
export const tableColumnRemove = (db: Db, args: RpcArgs<'fn_table_column_remove'>) =>
  db.rpc('fn_table_column_remove', args)

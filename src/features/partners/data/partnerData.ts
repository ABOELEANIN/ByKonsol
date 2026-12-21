// Database functions for partner data tables: which tables, their rows, save and delete a row.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_partner_delete_row */
export const partnerDeleteRow = (db: Db, args: RpcArgs<'fn_partner_delete_row'>) =>
  db.rpc('fn_partner_delete_row', args)

/** public.fn_partner_my_customers */
export const partnerMyCustomers = (db: Db) => db.rpc('fn_partner_my_customers')

/** public.fn_partner_rows */
export const partnerRows = (db: Db, args: RpcArgs<'fn_partner_rows'>) => db.rpc('fn_partner_rows', args)

/** public.fn_partner_save_row */
export const partnerSaveRow = (db: Db, args: RpcArgs<'fn_partner_save_row'>) => db.rpc('fn_partner_save_row', args)

/** public.fn_partner_tables */
export const partnerTables = (db: Db) => db.rpc('fn_partner_tables')

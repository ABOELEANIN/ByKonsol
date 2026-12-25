// How data comes in, per organization: by hand (MANUAL), read from a source (SOURCE), or both.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_order_entry_get: the choice for orders and master data (null = the signed-in user's organization). */
export const getEntryMode = (db: Db, company: string | null) => db.rpc('fn_order_entry_get', { p_company: company })

/** public.fn_data_entry_save: the choice for goods & services, bills of material, external organizations or locations. */
export const saveDataEntry = (db: Db, args: RpcArgs<'fn_data_entry_save'>) => db.rpc('fn_data_entry_save', args)

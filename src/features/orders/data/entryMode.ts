// Database calls for the PO/SO ORDER ENTRY setting (MANUAL / SOURCE / BOTH per company).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_order_entry_save: the Logistics Manager saves both modes. */
export const saveEntryMode = (db: Db, args: RpcArgs<'fn_order_entry_save'>) => db.rpc('fn_order_entry_save', args)

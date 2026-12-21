// Reads the orders URL page (server component) makes before it renders.
// Pages call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_can_edit_orders */
export const canEditOrders = (db: Db, args: RpcArgs<'fn_can_edit_orders'>) => db.rpc('fn_can_edit_orders', args)

/** public.fn_master_incoterms */
export const masterIncoterms = (db: Db) => db.rpc('fn_master_incoterms')

/** public.fn_master_uoms */
export const masterUoms = (db: Db) => db.rpc('fn_master_uoms')

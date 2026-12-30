// The work of the warehouse, STEP 5 of LIN and LOU (docs/adr/0073). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_warehouse_home: what waits to be unloaded and loaded, and the last 100 that are done. */
export const warehouseHome = (db: Db) => db.rpc('fn_warehouse_home')

/** public.fn_warehouse_save: when the goods were loaded or unloaded, how much of each line, and what is damaged. */
export const saveWarehouse = (db: Db, args: RpcArgs<'fn_warehouse_save'>) => db.rpc('fn_warehouse_save', args)

/** public.fn_warehouse_reopen: opens it again to correct it, with the reason. */
export const reopenWarehouse = (db: Db, args: RpcArgs<'fn_warehouse_reopen'>) => db.rpc('fn_warehouse_reopen', args)

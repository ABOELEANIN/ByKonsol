// The work of the warehouse, STEP 5 of LIN and LOU (docs/adr/0073). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_warehouse_home: what waits to be unloaded and loaded, and the last 100 that are done. */
export const warehouseHome = (db: Db) => db.rpc('fn_warehouse_home')

/** public.fn_warehouse_save: when the goods were loaded or unloaded, how much of each line, and what is damaged. */
export const saveWarehouse = (db: Db, args: RpcArgs<'fn_warehouse_save'>) => db.rpc('fn_warehouse_save', args)

/** public.fn_warehouse_reopen: opens it again to correct it, with the reason. */
export const reopenWarehouse = (db: Db, args: RpcArgs<'fn_warehouse_reopen'>) => db.rpc('fn_warehouse_reopen', args)

/** public.fn_receipt_save: the goods of an unloaded LIN come into stock with their GRN number and lot numbers. */
export const saveReceipt = (db: Db, args: RpcArgs<'fn_receipt_save'>) => db.rpc('fn_receipt_save', args)

/** public.fn_stock_home: every lot that is there, or the ones that fit the words. */
export const stockHome = (db: Db, words: string) => db.rpc('fn_stock_home', { p_q: words })

/** public.fn_stock_open: goods that were there before the app, with the paper that proves them. */
export const openStock = (db: Db, p: RpcArgs<'fn_stock_open'>['p']) => db.rpc('fn_stock_open', { p })

/** public.fn_stock_step: into quarantine, usable again, left with a paper, or corrected with a reason. */
export const stepStock = (db: Db, p: RpcArgs<'fn_stock_step'>['p']) => db.rpc('fn_stock_step', { p })

/** public.fn_stock_customs: Customs records that the duty of goods for a local customer is settled. */
export const clearStock = (db: Db, p: RpcArgs<'fn_stock_customs'>['p']) => db.rpc('fn_stock_customs', { p })

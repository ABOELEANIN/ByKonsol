// Database calls for the rule "one person at a time edits an order" (docs/ARCHITECTURE.md, "Data access").
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_order_edit_open: {token} for the first person, {name, opened_at} of who has it open for the others. */
export const openOrderEdit = (db: Db, args: RpcArgs<'fn_order_edit_open'>) => db.rpc('fn_order_edit_open', args)

/** public.fn_order_edit_keep: still open here; false when this screen lost the order. */
export const keepOrderEdit = (db: Db, args: RpcArgs<'fn_order_edit_keep'>) => db.rpc('fn_order_edit_keep', args)

/** public.fn_order_edit_close: the next person can edit the order. */
export const closeOrderEdit = (db: Db, args: RpcArgs<'fn_order_edit_close'>) => db.rpc('fn_order_edit_close', args)

/** public.fn_order_editors: the orders that other people of the organization are editing now. */
export const listOrderEditors = (db: Db, args: RpcArgs<'fn_order_editors'>) => db.rpc('fn_order_editors', args)

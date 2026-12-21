// Database calls for the order line item picker (item master lookups and "+ New item").
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_order_item_search: the company's items whose code or name matches. */
export const searchItems = (db: Db, args: RpcArgs<'fn_order_item_search'>) => db.rpc('fn_order_item_search', args)

/** public.fn_item_meta: item types and other choices for a new item. */
export const itemMeta = (db: Db, tenant: string) => db.rpc('fn_item_meta', { p_tenant: tenant })

/** public.fn_order_item_create: adds a missing item to the item master from an order line. */
export const createItem = (db: Db, args: RpcArgs<'fn_order_item_create'>) => db.rpc('fn_order_item_create', args)

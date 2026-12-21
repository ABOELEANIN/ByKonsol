// Database calls for orders shared between connected companies and the links between them.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_shared_orders: the other companies' orders made with this company. */
export const listSharedOrders = (db: Db, kind: string) => db.rpc('fn_shared_orders', { p_kind: kind })

/** public.fn_order_links_mine: this company's links to other companies' orders. */
export const listMyLinks = (db: Db, kind: string) => db.rpc('fn_order_links_mine', { p_kind: kind })

/** public.fn_order_link_suggest: own orders that look like the other company's order. */
export const suggestLinks = (db: Db, args: RpcArgs<'fn_order_link_suggest'>) => db.rpc('fn_order_link_suggest', args)

/** public.fn_order_link: links the other company's order to one of ours. */
export const linkOrder = (db: Db, args: RpcArgs<'fn_order_link'>) => db.rpc('fn_order_link', args)

/** public.fn_order_unlink: removes a link. */
export const unlinkOrder = (db: Db, link: string) => db.rpc('fn_order_unlink', { p_link: link })

/** public.fn_order_link_reject: the other order's owner rejects a link, with a note. */
export const rejectLink = (db: Db, args: RpcArgs<'fn_order_link_reject'>) => db.rpc('fn_order_link_reject', args)

/** public.fn_order_link_compare: both orders' lines side by side. */
export const compareLink = (db: Db, link: string) => db.rpc('fn_order_link_compare', { p_link: link })

/** public.fn_item_xref_set: remembers "their item code = my item code" (empty my code forgets it). */
export const setItemXref = (db: Db, args: RpcArgs<'fn_item_xref_set'>) => db.rpc('fn_item_xref_set', args)

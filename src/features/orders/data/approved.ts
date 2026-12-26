// Database calls for the approvals of orders (ops.order_revision, ops.order_check, ops.order_source, ops.order_message).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_order_versions: every approved version of an order with its terms, and who compared it with the ERP. */
export const orderVersions = (db: Db, order: string) => db.rpc('fn_order_versions', { p_order: order })

/** public.fn_order_differences: shipments on hold, declarations without an order, goods that left under a hold. */
export const orderDifferences = (db: Db) => db.rpc('fn_order_differences')

/** public.fn_order_sources: the connected systems and the last messages they sent. */
export const orderSources = (db: Db) => db.rpc('fn_order_sources')

/** public.fn_order_source_save: connects a system and gives its key once, or closes a connection with { close: id }. */
export const saveSource = (db: Db, p: Json) => db.rpc('fn_order_source_save', { p })

/** public.fn_order_classes: the rules for machinery, tools and samples, and the order lines that need one. */
export const orderClasses = (db: Db) => db.rpc('fn_order_classes')
/** public.fn_order_class_save: a rule as a draft; it counts once another person approved it. */
export const saveClass = (db: Db, p: Json) => db.rpc('fn_order_class_save', { p })
/** public.fn_order_class_step: APPROVE, REFUSE or WITHDRAW. */
export const stepClass = (db: Db, p: Json) => db.rpc('fn_order_class_step', { p })
/** public.fn_order_line_use: what the machine, tool or sample of an order line is meant for. */
export const saveLineUse = (db: Db, p: Json) => db.rpc('fn_order_line_use', { p })

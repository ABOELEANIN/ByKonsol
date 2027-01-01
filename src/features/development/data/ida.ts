// Database calls of the page INDUSTRIAL DEVELOPMENT AUTHORITY (schema cst).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_ida_home: licences, products, lines, requirements with the use of approvals, and local content. */
export const idaHome = (db: Db) => db.rpc('fn_ida_home')
/** public.fn_ida_capacity: capacity of products and lines in one year; a shared line is counted once. */
export const capacity = (db: Db, year: number) => db.rpc('fn_ida_capacity', { p_year: year })
/** public.fn_ida_plan: the material that a production plan needs, from the consumption figures that count. */
export const plan = (db: Db, p: Json) => db.rpc('fn_ida_plan', { p })

export const saveLicence = (db: Db, p: Json) => db.rpc('fn_ida_licence_save', { p })
export const licenceStep = (db: Db, p: Json) => db.rpc('fn_ida_licence_step', { p })
export const saveEvent = (db: Db, p: Json) => db.rpc('fn_ida_event_save', { p })
export const saveProduct = (db: Db, p: Json) => db.rpc('fn_ida_product_save', { p })
export const saveLine = (db: Db, p: Json) => db.rpc('fn_ida_line_save', { p })
export const saveCapacity = (db: Db, p: Json) => db.rpc('fn_ida_capacity_save', { p })
export const saveNeed = (db: Db, p: Json) => db.rpc('fn_ida_need_save', { p })
export const needStep = (db: Db, p: Json) => db.rpc('fn_ida_need_step', { p })
export const saveTake = (db: Db, p: Json) => db.rpc('fn_ida_take_save', { p })
export const takeStep = (db: Db, p: Json) => db.rpc('fn_ida_take_step', { p })
export const saveContent = (db: Db, p: Json) => db.rpc('fn_ida_content_save', { p })
export const contentStep = (db: Db, p: Json) => db.rpc('fn_ida_content_step', { p })
/** public.fn_ida_content_propose: one line per material of the product, from its newest lot. */
export const proposeContent = (db: Db, item: string) => db.rpc('fn_ida_content_propose', { p_item: item })

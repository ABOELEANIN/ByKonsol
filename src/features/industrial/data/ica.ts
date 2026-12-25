// Database calls of the page INDUSTRIAL CONTROL AUTHORITY (schema cst).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_ica_home: figures of the three layers, production orders, scrap, disagreements and kinds of loss. */
export const icaHome = (db: Db) => db.rpc('fn_ica_home')
/** public.fn_ica_recipes: the bills of material of a product, with their lines as a standard would copy them. */
export const recipes = (db: Db, item: string) => db.rpc('fn_ica_recipes', { p_item: item })
/** public.fn_ica_compare: standard, submitted, accepted and actual consumption of the orders finished between two days. */
export const compare = (db: Db, from: string, to: string) => db.rpc('fn_ica_compare', { p_from: from, p_to: to })
/** public.fn_ica_balance: where the material went between two days. */
export const balance = (db: Db, from: string, to: string, by: string) =>
  db.rpc('fn_ica_balance', { p_from: from, p_to: to, p_by: by })

export const saveFigures = (db: Db, p: Json) => db.rpc('fn_ica_norm_save', { p })
export const figuresStep = (db: Db, p: Json) => db.rpc('fn_ica_norm_step', { p })
export const saveTreatment = (db: Db, p: Json) => db.rpc('fn_ica_treatment_save', { p })
export const saveUse = (db: Db, p: Json) => db.rpc('fn_ica_use_save', { p })
export const saveOrder = (db: Db, p: Json) => db.rpc('fn_ica_order_save', { p })
export const orderStep = (db: Db, p: Json) => db.rpc('fn_ica_order_step', { p })
export const saveMove = (db: Db, p: Json) => db.rpc('fn_ica_move_save', { p })
export const undoMove = (db: Db, id: number, reason: string) =>
  db.rpc('fn_ica_move_undo', { p_move: id, p_reason: reason })
export const saveDispute = (db: Db, p: Json) => db.rpc('fn_ica_dispute_save', { p })

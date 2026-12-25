// Database calls of the page LANDED COST ADJUSTMENTS (schema cst).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_lca_home: the adjustments with their lots, and the settlements that are not in the cost yet. */
export const adjustmentsHome = (db: Db) => db.rpc('fn_lca_home')

export const saveAdjustment = (db: Db, p: Json) => db.rpc('fn_lca_save', { p })
export const adjustmentStep = (db: Db, p: Json) => db.rpc('fn_lca_step', { p })
/** Prepares the change of the landed cost of a settlement again; gives why it could not, or nothing */
export const retryAdjustment = (db: Db, settlement: string) => db.rpc('fn_lca_retry', { p_settlement: settlement })
/** Reads entries of the accounting program: { file_name, rows } */
export const importBooks = (db: Db, p: Json) => db.rpc('fn_books_import', { p })
export const reverseAdjustment = (db: Db, id: string, note: string) =>
  db.rpc('fn_lca_reverse', { p_id: id, p_note: note })

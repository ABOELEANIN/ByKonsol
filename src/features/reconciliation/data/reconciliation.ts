// Database calls for the reconciliation page (schema cst, docs/adr/0110).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_reconciliation: the lines of all eleven reconciliations, read from the pages that do the work. */
export const reconciliation = (db: Db) => db.rpc('fn_reconciliation')
/** public.fn_guarantee_statement_save: what the bank says is used of a guarantee; with undo it is taken back. */
export const saveStatement = (db: Db, p: Json) => db.rpc('fn_guarantee_statement_save', { p })

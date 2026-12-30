// Database calls of the page CUSTOMS FILES (schema cst).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_file_home: every customs file of the organization with its state and what comes next. */
export const filesHome = (db: Db) => db.rpc('fn_file_home')
/** public.fn_file_get: one file with the routes that fit, its checklist, the facts of customs, modules, papers and history. */
export const fileOf = (db: Db, id: string) => db.rpc('fn_file_get', { p_file: id })
/** public.fn_file_rules: every route with its sources and its answer for each purpose. */
export const fileRules = (db: Db) => db.rpc('fn_file_rules')

export const saveMovement = (db: Db, p: Json) => db.rpc('fn_file_answer', { p })
export const chooseRoute = (db: Db, p: Json) => db.rpc('fn_file_choose', { p })
export const saveItem = (db: Db, p: Json) => db.rpc('fn_file_item_save', { p })
export const saveFact = (db: Db, p: Json) => db.rpc('fn_file_event_save', { p })
export const fileStep = (db: Db, p: Json) => db.rpc('fn_file_step', { p })

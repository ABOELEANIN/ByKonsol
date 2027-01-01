import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_trn_home: the customs files that are a transit, with their plan (cst.transit) and what was done about late goods (cst.transit_step) */
export const transitHome = (db: Db) => db.rpc('fn_trn_home')
export const savePlan = (db: Db, p: Json) => db.rpc('fn_trn_save', { p })
/** One step written down, or with `undo` taken back */
export const saveStep = (db: Db, p: Json) => db.rpc('fn_trn_step', { p })

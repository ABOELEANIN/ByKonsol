// Database calls of the page CUSTOMS OBLIGATIONS (schema cst).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_obl_home: what is owed per import line and charge, the changes, the treatments, and what guarantees cover. */
export const obligationsHome = (db: Db, open: boolean) => db.rpc('fn_obl_home', { p_open: open })
/** public.fn_rgm_home: releases for the local market, and the lots, machines and new declarations to choose from. */
export const releasesHome = (db: Db) => db.rpc('fn_rgm_home')

export const saveChange = (db: Db, p: Json) => db.rpc('fn_obl_move_save', { p })
export const changeStep = (db: Db, p: Json) => db.rpc('fn_obl_move_step', { p })
export const saveTreatment = (db: Db, p: Json) => db.rpc('fn_obl_treatment_save', { p })
export const saveRelease = (db: Db, p: Json) => db.rpc('fn_rgm_save', { p })
export const releaseStep = (db: Db, p: Json) => db.rpc('fn_rgm_step', { p })

// Database calls of the page OPEN STEPS and of its permits (cst.permit, cst.permit_use).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_open_steps: what every team has to do now, worked out from the data, and what was finished in 90 days. */
export const openSteps = (db: Db) => db.rpc('fn_open_steps')
/** public.fn_permit_home: the permits with the goods they cover, and the zone permits of the customs files. */
export const permitHome = (db: Db) => db.rpc('fn_permit_home')
export const savePermit = (db: Db, p: Json) => db.rpc('fn_permit_save', { p })
export const endPermit = (db: Db, id: string, why: string) => db.rpc('fn_permit_end', { p_permit: id, p_why: why })
/** public.fn_permit_lines: the goods of running shipments that a permit can still cover. */
export const permitLines = (db: Db, id: string) => db.rpc('fn_permit_lines', { p_permit: id })
export const usePermit = (db: Db, p: Json) => db.rpc('fn_permit_use', { p })
export const takeBack = (db: Db, id: number, why: string) => db.rpc('fn_permit_use_back', { p_use: id, p_why: why })

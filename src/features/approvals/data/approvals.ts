// Database calls for the approvals page (ops.approval_handover, ops.approval_decision, ops.approval_setting).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_approvals: what waits, who stands in for whom, and what was decided here. */
export const approvals = (db: Db) => db.rpc('fn_approvals')

/** public.fn_approval_decide: approves or refuses one thing, in the own name or for an absent manager. */
export const decide = (db: Db, p: Json) => db.rpc('fn_approval_decide', { p })

/** public.fn_approval_handover_save: hands approvals over for some days, or ends a hand-over with { end: id }. */
export const saveHandover = (db: Db, p: Json) => db.rpc('fn_approval_handover_save', { p })

/** public.fn_approval_setting_save: after how many days people are told. */
export const saveSetting = (db: Db, remind: number, late: number) =>
  db.rpc('fn_approval_setting_save', { p_remind: remind, p_late: late })

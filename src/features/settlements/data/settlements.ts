// Database calls of the page CUSTOMS SETTLEMENTS (schema cst).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_stl_home: settlements with their amounts, the rules of the charge, and what a yearly report found. */
export const settlementsHome = (db: Db) => db.rpc('fn_stl_home')

export const saveSettlement = (db: Db, p: Json) => db.rpc('fn_stl_save', { p })
export const settlementStep = (db: Db, p: Json) => db.rpc('fn_stl_step', { p })
export const paySettlement = (db: Db, p: Json) => db.rpc('fn_stl_pay', { p })
export const undoPayment = (db: Db, id: number, note: string) => db.rpc('fn_stl_pay_undo', { p_id: id, p_note: note })
/** An answer to a difference that is not a payment; a second person approves it */
export const saveAnswer = (db: Db, p: Json) => db.rpc('fn_exp_answer_save', { p })
export const answerStep = (db: Db, id: string, action: string, note: string) =>
  db.rpc('fn_exp_answer_step', { p_id: id, p_action: action, p_note: note })
export const ruleStep = (db: Db, id: number, action: string, note: string) =>
  db.rpc('fn_stl_rule_step', { p_id: id, p_action: action, p_note: note })
/** public.fn_exc_home: the exceptions, and the records whose rule nobody confirmed */
export const exceptionsHome = (db: Db) => db.rpc('fn_exc_home')
export const saveException = (db: Db, p: Json) => db.rpc('fn_exc_save', { p })
export const exceptionStep = (db: Db, p: Json) => db.rpc('fn_exc_step', { p })
export const saveRule = (db: Db, p: Json) => db.rpc('fn_stl_rule_save', { p })

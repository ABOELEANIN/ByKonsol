// Database calls for customs finance (schema cst, docs/adr/0111).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_finance_home: the seven figures of every import declaration, and the decisions about HS codes. */
export const financeHome = (db: Db) => db.rpc('fn_finance_home')
/** public.fn_finance_file: one declaration with its figures, payments, customs value and versions. */
export const financeFile = (db: Db, declaration: string) => db.rpc('fn_finance_file', { p_declaration: declaration })
/** public.fn_finance_rules: anti-dumping and safeguard duty and the versions of the tariff; one list for all. */
export const financeRules = (db: Db) => db.rpc('fn_finance_rules')
export const saveFigures = (db: Db, p: Json) => db.rpc('fn_finance_figures_save', { p })
export const savePayment = (db: Db, p: Json) => db.rpc('fn_finance_pay', { p })
export const undoPayment = (db: Db, payment: string, why: string) =>
  db.rpc('fn_finance_pay_undo', { p_payment: payment, p_why: why })
export const saveValue = (db: Db, p: Json) => db.rpc('fn_finance_value_save', { p })
export const saveDecision = (db: Db, p: Json) => db.rpc('fn_finance_hs_save', { p })
export const saveRule = (db: Db, p: Json) => db.rpc('fn_finance_rule_save', { p })

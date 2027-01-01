// Database calls for inspections and approvals by authorities (schema cst, docs/adr/0107).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_authority_home: the flows, the goods that no flow covers yet, and the goods that need none. */
export const authorityHome = (db: Db) => db.rpc('fn_authority_home')
/** public.fn_authority_scope: the HS codes each authority looks at; one list for all organizations. */
export const authorityScope = (db: Db) => db.rpc('fn_authority_scope')
export const saveScope = (db: Db, p: Json) => db.rpc('fn_authority_scope_save', { p })
/** public.fn_authority_day_list: how many days each authority gives; one list for all organizations. */
export const dayList = (db: Db) => db.rpc('fn_authority_day_list')
export const saveDayRule = (db: Db, p: Json) => db.rpc('fn_authority_day_save', { p })
export const startFlow = (db: Db, p: Json) => db.rpc('fn_authority_start', { p })
export const saveStep = (db: Db, p: Json) => db.rpc('fn_authority_step', { p })
export const takeBack = (db: Db, step: number, why: string) =>
  db.rpc('fn_authority_step_back', { p_step: step, p_why: why })
export const saveDays = (db: Db, p: Json) => db.rpc('fn_authority_days_save', { p })
export const saveExempt = (db: Db, p: Json) => db.rpc('fn_authority_exempt_save', { p })
/** The IMEI numbers of one line of goods in a flow */
export const units = (db: Db, flow: string, line: string) =>
  db.rpc('fn_authority_units', { p_case: flow, p_line: line })
export const saveUnits = (db: Db, flow: string, line: string, numbers: string) =>
  db.rpc('fn_authority_units_save', { p_case: flow, p_line: line, p_numbers: numbers })

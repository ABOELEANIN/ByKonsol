// Database calls of the page COMPLIANCE TESTS (tables ops.compliance_*). Only names of listed tests are ever sent, never SQL.
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_compliance_home: the tests with their last result, rules, runs, defects, history and what this person may do. */
export const complianceHome = (db: Db) => db.rpc('fn_compliance_home')
/** public.fn_compliance_run: one run with every test and step, failed ones first. */
export const complianceRun = (db: Db, id: string) => db.rpc('fn_compliance_run', { p_id: id })

export const askRun = (db: Db, kind: string, what: string) =>
  db.rpc('fn_compliance_ask', { p_kind: kind, ...(what && { p_what: what }) })
export const stopRun = (db: Db, id: string) => db.rpc('fn_compliance_stop', { p_id: id })
export const reviewRun = (db: Db, id: string, accept: boolean, note: string) =>
  db.rpc('fn_compliance_review', { p_id: id, p_accept: accept, p_note: note })
export const resetDemo = (db: Db, reason: string) => db.rpc('fn_compliance_reset', { p_reason: reason })
export const noteExport = (db: Db, id: string, format: string) =>
  db.rpc('fn_compliance_exported', { p_id: id, p_format: format })
export const saveDefect = (db: Db, p: Json) => db.rpc('fn_compliance_defect_save', { p })
export const giveRight = (db: Db, person: string, what: string, on: boolean) =>
  db.rpc('fn_compliance_right', { p_person: person, p_what: what, p_on: on })

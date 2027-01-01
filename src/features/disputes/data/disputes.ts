// Database calls for the compliance register and disputes with customs (schema cst, docs/adr/0109).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_compliance_register: every open point with its page, the disputes, the findings and their actions. */
export const registerHome = (db: Db) => db.rpc('fn_compliance_register')
export const saveDispute = (db: Db, p: Json) => db.rpc('fn_dispute_save', { p })
export const saveStep = (db: Db, p: Json) => db.rpc('fn_dispute_step', { p })
export const saveMandate = (db: Db, p: Json) => db.rpc('fn_mandate_save', { p })
export const saveFinding = (db: Db, p: Json) => db.rpc('fn_finding_save', { p })

// Database calls for proofs of origin and the comparison of agreements (schema cst).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_coo_home: proofs, exports, received lots and the agreements. */
export const originHome = (db: Db) => db.rpc('fn_coo_home')

/** public.fn_coo_compare: one export under every agreement. Nothing is stored. */
export const compare = (db: Db, consumption: number, exWorks: number) =>
  db.rpc('fn_coo_compare', { p_consumption: consumption, p_ex_works: exWorks })

export const saveProof = (db: Db, p: Json) => db.rpc('fn_coo_proof_save', { p })
/** public.fn_coo_answer_save: one answer to one question about a proof; the older answers stay. */
export const saveAnswer = (db: Db, p: Json) => db.rpc('fn_coo_answer_save', { p })
/** public.fn_coo_check_save: an authority asks about a proof. */
export const saveCheck = (db: Db, p: Json) => db.rpc('fn_coo_check_save', { p })
export const answerCheck = (db: Db, p: Json) => db.rpc('fn_coo_check_answer', { p })
export const proofStep = (db: Db, p: Json) => db.rpc('fn_coo_proof_step', { p })

/** public.fn_coo_rules: the rules of every agreement, and the countries whose materials count. */
export const ruleBook = (db: Db) => db.rpc('fn_coo_rules')
export const saveRule = (db: Db, p: Json) => db.rpc('fn_coo_rule_save', { p })
/** public.fn_coo_agreement_save: which marks of a certificate an agreement accepts. */
export const saveAgreement = (db: Db, p: Json) => db.rpc('fn_coo_agreement_save', { p })

// Database calls of the customs rules (cst.customs_rule, its versions and the answers of the engine).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_rule_home: every rule with its versions, and the lists a rule is written with. */
export const ruleHome = (db: Db, lang: string) => db.rpc('fn_rule_home', { p_lang: lang })
export const saveRule = (db: Db, p: Json) => db.rpc('fn_rule_save', { p })
/** public.fn_rule_step: reviewed, back to a draft, approved or ended. */
export const ruleStep = (db: Db, p: Json) => db.rpc('fn_rule_step', { p })
/** public.fn_rule_answers: what the rules say about a customs file now, and what they answered before. */
export const ruleAnswers = (db: Db, file: string) => db.rpc('fn_rule_answers', { p_file: file })
export const askRules = (db: Db, file: string) => db.rpc('fn_rule_ask', { p_file: file })

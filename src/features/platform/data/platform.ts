// Database functions for the Super Admin platform screens: website and sign-in page content, AI learning engine, legal registry.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { RpcName } from '@/infra/supabase/database.types'
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_ai_manager_set */
export const aiManagerSet = (db: Db, args: RpcArgs<'fn_ai_manager_set'>) => db.rpc('fn_ai_manager_set', args)

/** public.fn_ai_manager_status */
export const aiManagerStatus = (db: Db) => db.rpc('fn_ai_manager_status')

/** public.fn_flow_ai_status */
export const flowAiStatus = (db: Db) => db.rpc('fn_flow_ai_status')

/** public.fn_learn_dashboard */
export const learnDashboard = (db: Db) => db.rpc('fn_learn_dashboard')

/** public.fn_learn_legal_add */
export const learnLegalAdd = (db: Db, args: RpcArgs<'fn_learn_legal_add'>) => db.rpc('fn_learn_legal_add', args)

/** public.fn_learn_legal_flags */
export const learnLegalFlags = (db: Db, args: RpcArgs<'fn_learn_legal_flags'>) => db.rpc('fn_learn_legal_flags', args)

/** public.fn_learn_legal_review */
export const learnLegalReview = (db: Db, args: RpcArgs<'fn_learn_legal_review'>) =>
  db.rpc('fn_learn_legal_review', args)

/** public.fn_learn_set_personal */
export const learnSetPersonal = (db: Db, args: RpcArgs<'fn_learn_set_personal'>) =>
  db.rpc('fn_learn_set_personal', args)

/** public.fn_lex_dashboard */
export const lexDashboard = (db: Db) => db.rpc('fn_lex_dashboard')

/** public.fn_lex_glossary */
export const lexGlossary = (db: Db) => db.rpc('fn_lex_glossary')

/** public.fn_lex_inbox_add */
export const lexInboxAdd = (db: Db, args: RpcArgs<'fn_lex_inbox_add'>) => db.rpc('fn_lex_inbox_add', args)

/** public.fn_lex_instrument */
export const lexInstrument = (db: Db, args: RpcArgs<'fn_lex_instrument'>) => db.rpc('fn_lex_instrument', args)

/** public.fn_lex_links_add */
export const lexLinksAdd = (db: Db, args: RpcArgs<'fn_lex_links_add'>) => db.rpc('fn_lex_links_add', args)

/** public.fn_lex_live */
export const lexLive = (db: Db) => db.rpc('fn_lex_live')

/** public.fn_lex_mark_seen */
export const lexMarkSeen = (db: Db) => db.rpc('fn_lex_mark_seen')

/** public.fn_lex_query_save */
export const lexQuerySave = (db: Db, args: RpcArgs<'fn_lex_query_save'>) => db.rpc('fn_lex_query_save', args)

/** public.fn_lex_question_add */
export const lexQuestionAdd = (db: Db, args: RpcArgs<'fn_lex_question_add'>) => db.rpc('fn_lex_question_add', args)

/** public.fn_lex_search */
export const lexSearch = (db: Db, args: RpcArgs<'fn_lex_search'>) => db.rpc('fn_lex_search', args)

/** public.fn_lex_source_save */
export const lexSourceSave = (db: Db, args: RpcArgs<'fn_lex_source_save'>) => db.rpc('fn_lex_source_save', args)

/** public.fn_publish_site */
export const publishSite = (db: Db, args: RpcArgs<'fn_publish_site'>) => db.rpc('fn_publish_site', args)

/** public.fn_set_ai_key */
export const setAiKey = (db: Db, args: RpcArgs<'fn_set_ai_key'>) => db.rpc('fn_set_ai_key', args)

/** A legal engine action chosen by its button (function name passed at run time). */
export const runLegalAction = (db: Db, fn: string) => db.rpc(fn as RpcName)

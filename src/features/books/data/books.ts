// Database calls of the page CHECK AGAINST THE BOOKS (schema cst).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_books_home: the rules of Finance, the exchange differences with their entries, and every amount beside the books */
export const booksHome = (db: Db) => db.rpc('fn_books_home')
export const saveRule = (db: Db, p: Json) => db.rpc('fn_fx_rule_save', { p })
export const ruleStep = (db: Db, p: Json) => db.rpc('fn_fx_rule_step', { p })
/** Prepares the entry of one difference: { settlement_id, source } */
export const bookDifference = (db: Db, p: Json) => db.rpc('fn_fx_book', { p })
export const entryStep = (db: Db, p: Json) => db.rpc('fn_fx_entry_step', { p })

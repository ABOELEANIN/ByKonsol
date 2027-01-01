// Reference lists the shared pickers read: currencies (view over Master Data) and UN/LOCODE places,
// and the user's language. Only data/ folders call .from()/.rpc() (docs/adr/0006-data-access.md).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** All currencies by code (public.currencies). */
export const currencies = (db: Db) => db.from('currencies').select('code,name').order('code')

/** public.fn_unlocode_search */
export const unlocodeSearch = (db: Db, args: RpcArgs<'fn_unlocode_search'>) => db.rpc('fn_unlocode_search', args)

/** public.fn_vehicles */
export const vehicles = (db: Db) => db.rpc('fn_vehicles')

/** public.fn_set_my_language */
export const setMyLanguage = (db: Db, args: RpcArgs<'fn_set_my_language'>) => db.rpc('fn_set_my_language', args)

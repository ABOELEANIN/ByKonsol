// Database functions for documentation and document settings.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_app_doc_get */
export const appDocGet = (db: Db, args: RpcArgs<'fn_app_doc_get'>) => db.rpc('fn_app_doc_get', args)

/** public.fn_app_doc_live_map */
export const appDocLiveMap = (db: Db) => db.rpc('fn_app_doc_live_map')

/** public.fn_app_doc_publish */
export const appDocPublish = (db: Db, args: RpcArgs<'fn_app_doc_publish'>) => db.rpc('fn_app_doc_publish', args)

/** public.fn_app_doc_watch_run_now */
export const appDocWatchRunNow = (db: Db) => db.rpc('fn_app_doc_watch_run_now')

/** public.fn_app_docs_list */
export const appDocsList = (db: Db, args: RpcArgs<'fn_app_docs_list'>) => db.rpc('fn_app_docs_list', args)

/** public.fn_doc_settings_companies */
export const docSettingsCompanies = (db: Db) => db.rpc('fn_doc_settings_companies')

/** public.fn_doc_settings_copy */
export const docSettingsCopy = (db: Db, args: RpcArgs<'fn_doc_settings_copy'>) => db.rpc('fn_doc_settings_copy', args)

/** public.fn_doc_settings_get */
export const docSettingsGet = (db: Db, args: RpcArgs<'fn_doc_settings_get'>) => db.rpc('fn_doc_settings_get', args)

/** public.fn_doc_settings_save */
export const docSettingsSave = (db: Db, args: RpcArgs<'fn_doc_settings_save'>) => db.rpc('fn_doc_settings_save', args)

/** public.fn_ui_queue */
export const uiQueue = (db: Db, args: RpcArgs<'fn_ui_queue'>) => db.rpc('fn_ui_queue', args)

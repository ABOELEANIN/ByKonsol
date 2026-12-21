// Database functions the external data API admin, export and tests API routes call (server side, any Supabase client).
// Routes call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { AnyDb, RpcArgs } from '@/infra/supabase/types'

/** public.fn_intel_all_get */
export const intelAllGet = (db: AnyDb) => db.rpc('fn_intel_all_get')

/** public.fn_intel_credential_env_names */
export const intelCredentialEnvNames = (db: AnyDb) => db.rpc('fn_intel_credential_env_names')

/** public.fn_intel_mark_credentials */
export const intelMarkCredentials = (db: AnyDb, args: RpcArgs<'fn_intel_mark_credentials'>) =>
  db.rpc('fn_intel_mark_credentials', args)

/** public.fn_intel_provider */
export const intelProvider = (db: AnyDb, args: RpcArgs<'fn_intel_provider'>) => db.rpc('fn_intel_provider', args)

/** public.fn_intel_providers */
export const intelProviders = (db: AnyDb, args: RpcArgs<'fn_intel_providers'>) => db.rpc('fn_intel_providers', args)

/** public.fn_intel_search */
export const intelSearch = (db: AnyDb, args: RpcArgs<'fn_intel_search'>) => db.rpc('fn_intel_search', args)

/** public.fn_intel_set_all */
export const intelSetAll = (db: AnyDb, args: RpcArgs<'fn_intel_set_all'>) => db.rpc('fn_intel_set_all', args)

/** public.fn_intel_set_enabled */
export const intelSetEnabled = (db: AnyDb, args: RpcArgs<'fn_intel_set_enabled'>) =>
  db.rpc('fn_intel_set_enabled', args)

/** public.fn_intel_set_job */
export const intelSetJob = (db: AnyDb, args: RpcArgs<'fn_intel_set_job'>) => db.rpc('fn_intel_set_job', args)

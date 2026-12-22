// Feature switches and modules switched on per company (public.organization_module_settings).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_features_get */
export const featuresGet = (db: Db, args: RpcArgs<'fn_features_get'> = { p_company: null }) =>
  db.rpc('fn_features_get', args)

/** public.fn_feature_save */
export const featureSave = (db: Db, args: RpcArgs<'fn_feature_save'>) => db.rpc('fn_feature_save', args)

/** public.fn_modules_get */
export const modulesGet = (db: Db, args: RpcArgs<'fn_modules_get'> = { p_company: null }) =>
  db.rpc('fn_modules_get', args)

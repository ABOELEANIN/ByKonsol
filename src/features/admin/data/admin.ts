// Database functions for the admin screens: translations, integrations, tools, settings, sessions.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_intel_all_get */
export const intelAllGet = (db: Db) => db.rpc('fn_intel_all_get')

/** public.fn_intel_monitor */
export const intelMonitor = (db: Db) => db.rpc('fn_intel_monitor')

/** public.fn_intel_provider */
export const intelProvider = (db: Db, args: RpcArgs<'fn_intel_provider'>) => db.rpc('fn_intel_provider', args)

/** public.fn_intel_providers */
export const intelProviders = (db: Db, args: RpcArgs<'fn_intel_providers'>) => db.rpc('fn_intel_providers', args)

/** public.fn_intel_search */
export const intelSearch = (db: Db, args: RpcArgs<'fn_intel_search'>) => db.rpc('fn_intel_search', args)

/** public.fn_session_admin_end */
export const sessionAdminEnd = (db: Db, args: RpcArgs<'fn_session_admin_end'>) => db.rpc('fn_session_admin_end', args)

/** public.fn_session_admin_list */
export const sessionAdminList = (db: Db) => db.rpc('fn_session_admin_list')

/** public.fn_session_limits_save */
export const sessionLimitsSave = (db: Db, args: RpcArgs<'fn_session_limits_save'>) =>
  db.rpc('fn_session_limits_save', args)

/** public.fn_tool_usage */
export const toolUsage = (db: Db) => db.rpc('fn_tool_usage')

/** public.fn_tr_audit_list12 */
export const trAuditList12 = (db: Db, args: RpcArgs<'fn_tr_audit_list12'>) => db.rpc('fn_tr_audit_list12', args)

/** public.fn_tr_audit_save12 */
export const trAuditSave12 = (db: Db, args: RpcArgs<'fn_tr_audit_save12'>) => db.rpc('fn_tr_audit_save12', args)

/** public.fn_data_quality_latest: latest nightly data quality score per rule (Portal Super Admin / Portal Admins). */
export const dataQualityLatest = (db: Db) => db.rpc('fn_data_quality_latest')

/** public.fn_query_speed: the database calls that took most time in the last 7 days (Portal Super Admin / Portal Admins). */
export const querySpeed = (db: Db) => db.rpc('fn_query_speed', { p_days: 7 })

/** public.fn_real_speed_add: counts measurements of the signed-in person's browser, without the person. */
export const realSpeedAdd = (db: Db, args: RpcArgs<'fn_real_speed_add'>) => db.rpc('fn_real_speed_add', args)

/** public.fn_real_speed: page and server speed as people got it in the last 7 days (Portal Super Admin / Portal Admins). */
export const realSpeed = (db: Db) => db.rpc('fn_real_speed', { p_days: 7 })

/** public.fn_engineering_health: the measures of ENGINEERING HEALTH, now, before and over 30 days (Portal Super Admin). */
export const engineeringHealth = (db: Db) => db.rpc('fn_engineering_health')

/** public.fn_demo_state: how many changes in the demo wait for a reset, the last one and the next one (Portal Super Admin / Portal Admins). */
export const demoState = (db: Db) => db.rpc('fn_demo_state')

/** public.fn_demo_reset: puts back what demo visitors changed (Portal Super Admin / Portal Admins). */
export const demoReset = (db: Db) => db.rpc('fn_demo_reset')

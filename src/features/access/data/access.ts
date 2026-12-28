// Act as (partner, Portal Customer manager, internal user), plan upgrade requests and the session guard.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_act_as_admin_start: the Portal Super Admin works as Portal Admin. */
export const actAsAdminStart = (db: Db) => db.rpc('fn_act_as_admin_start')

/** public.fn_act_as_admin_stop */
export const actAsAdminStop = (db: Db) => db.rpc('fn_act_as_admin_stop')

/** public.fn_act_as_customers */
export const actAsCustomers = (db: Db) => db.rpc('fn_act_as_customers')

/** public.fn_act_as_current */
export const actAsCurrent = (db: Db) => db.rpc('fn_act_as_current')

/** public.fn_act_as_external_start */
export const actAsExternalStart = (db: Db, args: RpcArgs<'fn_act_as_external_start'>) =>
  db.rpc('fn_act_as_external_start', args)

/** public.fn_act_as_internal_start */
export const actAsInternalStart = (db: Db, args: RpcArgs<'fn_act_as_internal_start'>) =>
  db.rpc('fn_act_as_internal_start', args)

/** public.fn_act_as_internal_stop */
export const actAsInternalStop = (db: Db) => db.rpc('fn_act_as_internal_stop')

/** public.fn_act_as_internal_users */
export const actAsInternalUsers = (db: Db, args: RpcArgs<'fn_act_as_internal_users'>) =>
  db.rpc('fn_act_as_internal_users', args)

/** public.fn_act_as_manager_start */
export const actAsManagerStart = (db: Db, args: RpcArgs<'fn_act_as_manager_start'>) =>
  db.rpc('fn_act_as_manager_start', args)

/** public.fn_act_as_manager_stop */
export const actAsManagerStop = (db: Db) => db.rpc('fn_act_as_manager_stop')

/** public.fn_act_as_parties_for_v2 */
export const actAsPartiesForV2 = (db: Db, args: RpcArgs<'fn_act_as_parties_for_v2'>) =>
  db.rpc('fn_act_as_parties_for_v2', args)

/** public.fn_act_as_parties_v2 */
export const actAsPartiesV2 = (db: Db, args: RpcArgs<'fn_act_as_parties_v2'>) => db.rpc('fn_act_as_parties_v2', args)

/** public.fn_act_as_records: shipments and orders of a demo organization the one acted for takes part in. */
export const actAsRecords = (db: Db) => db.rpc('fn_act_as_records')

/** public.fn_act_as_set_step */
export const actAsSetStep = (db: Db, args: RpcArgs<'fn_act_as_set_step'>) => db.rpc('fn_act_as_set_step', args)

/** public.fn_act_as_start */
export const actAsStart = (db: Db, args: RpcArgs<'fn_act_as_start'>) => db.rpc('fn_act_as_start', args)

/** public.fn_act_as_start_for */
export const actAsStartFor = (db: Db, args: RpcArgs<'fn_act_as_start_for'>) => db.rpc('fn_act_as_start_for', args)

/** public.fn_act_as_steps */
export const actAsSteps = (db: Db) => db.rpc('fn_act_as_steps')

/** public.fn_act_as_stop */
export const actAsStop = (db: Db) => db.rpc('fn_act_as_stop')

/** public.fn_session_flag_bot */
export const sessionFlagBot = (db: Db, args: RpcArgs<'fn_session_flag_bot'>) => db.rpc('fn_session_flag_bot', args)

/** public.fn_session_policy */
export const sessionPolicy = (db: Db) => db.rpc('fn_session_policy')

/** public.fn_session_touch */
export const sessionTouch = (db: Db, args: RpcArgs<'fn_session_touch'>) => db.rpc('fn_session_touch', args)

/** public.fn_upgrade_decide */
export const upgradeDecide = (db: Db, args: RpcArgs<'fn_upgrade_decide'>) => db.rpc('fn_upgrade_decide', args)

/** public.fn_upgrade_request */
export const upgradeRequest = (db: Db, args: RpcArgs<'fn_upgrade_request'>) => db.rpc('fn_upgrade_request', args)

/** public.fn_upgrade_requests */
export const upgradeRequests = (db: Db) => db.rpc('fn_upgrade_requests')

/** public.fn_upgrade_status */
export const upgradeStatus = (db: Db) => db.rpc('fn_upgrade_status')

/** A user's stored portal role (public.users), not the role they are acting as. */
export const storedRole = (db: Db, userId: string) =>
  db.from('users').select('portal_role').eq('id', userId).maybeSingle()

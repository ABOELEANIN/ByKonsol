// Database functions of the process (workflow) builder: drafts, locks, versions, tests, AI.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_flow_add */
export const flowAdd = (db: Db, args: RpcArgs<'fn_flow_add'>) => db.rpc('fn_flow_add', args)

/** public.fn_flow_ai_decide */
export const flowAiDecide = (db: Db, args: RpcArgs<'fn_flow_ai_decide'>) => db.rpc('fn_flow_ai_decide', args)

/** public.fn_ai_spending: what the AI cost this organization this month, and its limit */
export const aiSpending = (db: Db, args: RpcArgs<'fn_ai_spending'>) => db.rpc('fn_ai_spending', args)
/** public.fn_ai_limit_set: no amount means the general limit again */
export const aiLimitSet = (db: Db, args: RpcArgs<'fn_ai_limit_set'>) => db.rpc('fn_ai_limit_set', args)
/** public.fn_flow_ai_status */
export const flowAiStatus = (db: Db) => db.rpc('fn_flow_ai_status')

/** public.fn_flow_autolayout */
export const flowAutolayout = (db: Db, args: RpcArgs<'fn_flow_autolayout'>) => db.rpc('fn_flow_autolayout', args)

/** public.fn_flow_build */
export const flowBuild = (db: Db, args: RpcArgs<'fn_flow_build'>) => db.rpc('fn_flow_build', args)

/** public.fn_flow_delete_node */
export const flowDeleteNode = (db: Db, args: RpcArgs<'fn_flow_delete_node'>) => db.rpc('fn_flow_delete_node', args)

/** public.fn_flow_discard */
export const flowDiscard = (db: Db, args: RpcArgs<'fn_flow_discard'>) => db.rpc('fn_flow_discard', args)

/** public.fn_flow_history */
export const flowHistory = (db: Db, args: RpcArgs<'fn_flow_history'>) => db.rpc('fn_flow_history', args)

/** public.fn_flow_init */
export const flowInit = (db: Db, args: RpcArgs<'fn_flow_init'>) => db.rpc('fn_flow_init', args)

/** public.fn_flow_load */
export const flowLoad = (db: Db, args: RpcArgs<'fn_flow_load'>) => db.rpc('fn_flow_load', args)

/** public.fn_flow_lock */
export const flowLock = (db: Db, args: RpcArgs<'fn_flow_lock'>) => db.rpc('fn_flow_lock', args)

/** public.fn_flow_paste */
export const flowPaste = (db: Db, args: RpcArgs<'fn_flow_paste'>) => db.rpc('fn_flow_paste', args)

/** public.fn_flow_pin */
export const flowPin = (db: Db, args: RpcArgs<'fn_flow_pin'>) => db.rpc('fn_flow_pin', args)

/** public.fn_flow_publish */
export const flowPublish = (db: Db, args: RpcArgs<'fn_flow_publish'>) => db.rpc('fn_flow_publish', args)

/** public.fn_flow_restore */
export const flowRestore = (db: Db, args: RpcArgs<'fn_flow_restore'>) => db.rpc('fn_flow_restore', args)

/** public.fn_flow_runs */
export const flowRuns = (db: Db, args: RpcArgs<'fn_flow_runs'>) => db.rpc('fn_flow_runs', args)

/** public.fn_flow_save_point */
export const flowSavePoint = (db: Db, args: RpcArgs<'fn_flow_save_point'>) => db.rpc('fn_flow_save_point', args)

/** public.fn_flow_snapshot */
export const flowSnapshot = (db: Db, args: RpcArgs<'fn_flow_snapshot'>) => db.rpc('fn_flow_snapshot', args)

/** public.fn_flow_start_manual */
export const flowStartManual = (db: Db, args: RpcArgs<'fn_flow_start_manual'>) => db.rpc('fn_flow_start_manual', args)

/** public.fn_flow_stats */
export const flowStats = (db: Db, args: RpcArgs<'fn_flow_stats'>) => db.rpc('fn_flow_stats', args)

/** public.fn_flow_test_answer */
export const flowTestAnswer = (db: Db, args: RpcArgs<'fn_flow_test_answer'>) => db.rpc('fn_flow_test_answer', args)

/** public.fn_flow_test_clear */
export const flowTestClear = (db: Db, args: RpcArgs<'fn_flow_test_clear'>) => db.rpc('fn_flow_test_clear', args)

/** public.fn_flow_test_start */
export const flowTestStart = (db: Db, args: RpcArgs<'fn_flow_test_start'>) => db.rpc('fn_flow_test_start', args)

/** public.fn_flow_validate */
export const flowValidate = (db: Db, args: RpcArgs<'fn_flow_validate'>) => db.rpc('fn_flow_validate', args)

// Database functions for reports.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_reports */
export const runReport = (db: Db, args: RpcArgs<'fn_reports'>) => db.rpc('fn_reports', args)

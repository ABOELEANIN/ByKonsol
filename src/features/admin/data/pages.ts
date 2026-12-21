// Reads the admin URL pages (server components) make before they render.
// Pages call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_change_log */
export const changeLog = (db: Db, args: RpcArgs<'fn_change_log'>) => db.rpc('fn_change_log', args)

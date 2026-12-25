// Database calls of the page MATERIAL TRACE.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Db } from '@/infra/supabase/types'

/** public.fn_trace_home: lots, exports and the balance of each material by customs regime, all that fit what is looked for. */
export const traceHome = (db: Db, find: string) => db.rpc('fn_trace_home', { p_find: find })
/** public.fn_trace_lot: every step of one lot, from its order to the books, and the lots it was made of. */
export const traceLot = (db: Db, item: string, lot: string) => db.rpc('fn_trace_lot', { p_item: item, p_lot: lot })
/** public.fn_trace_export: the lots an export was made of, each with its customs regime. */
export const traceExport = (db: Db, id: number) => db.rpc('fn_trace_export', { p_consumption: id })

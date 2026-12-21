// Database calls for the REPORTS pages: every total is worked out in public.fn_reports.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** Shipments per page of the SHIPMENT REGISTER (the database caps one call at 1000). */
export const REGISTER_PAGE = 200

/**
 * public.fn_reports: the totals of one report tab (p_section = the tab key, e.g. 'overview', 'shipments').
 * For 'shipments' the register is searched (p_q) and paged (p_limit, p_offset) in the database.
 */
export const getReport = (db: Db, args: RpcArgs<'fn_reports'>) => db.rpc('fn_reports', args)

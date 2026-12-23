// Database calls for the REPORTS pages: every total is worked out in public.fn_reports.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** Shipments per page of the SHIPMENT REGISTER, and the most that the database gives in one call. */
export const REGISTER_PAGE = 200
export const REGISTER_MOST = 1000

/**
 * public.fn_reports: the totals of one report tab (p_section = the tab key, e.g. 'overview', 'shipments').
 * For 'shipments' the register is searched (p_q) and paged (p_limit, p_offset) in the database.
 */
export const getReport = (db: Db, args: RpcArgs<'fn_reports'>) => db.rpc('fn_reports', args)

/** What public.fn_reports answers; only the part of the asked section is filled. */
export type Rep = {
  summary: { total: number; open: number; completed: number; cancelled: number; avg_days: number | null; late: number }
  by_module: { module: string; total: number; open: number; completed: number; avg_days: number | null }[]
  by_month: { month: string; created: number; completed: number }[]
  steps: {
    module: string
    phase: string
    step: string
    party: string | null
    sla_hours: number | null
    done: number
    open: number
    skipped: number
    avg_hours: number | null
    late: number
    overdue_now: number
  }[]
  overdue: {
    shipment_id: string
    reference: string | null
    module: string
    step: string
    party: string | null
    due_at: string
    hours_late: number
  }[]
  overdue_total?: number | null
  forwarders: {
    lsp: string
    quotes: number
    selected: number
    shipments: number
    currency: string | null
    avg_rate: number | null
    min_rate: number | null
    avg_transit: number | null
  }[]
  tools: { tool: string; code: string; runs: number; pass: number; fail: number; review: number }[]
  shipments_total?: number | null
  shipments: {
    id: string
    reference: string | null
    module: string
    status: string
    is_test: boolean
    created_at: string
    completed_at: string | null
    due_at: string | null
    days: number | null
    pol: string | null
    pod: string | null
    incoterm: string | null
    steps_done: number
    steps_total: number
  }[]
}

/** The filters above every report. */
export type ReportArgs = { p_from: string | null; p_to: string | null; p_module: string | null; p_test: boolean }

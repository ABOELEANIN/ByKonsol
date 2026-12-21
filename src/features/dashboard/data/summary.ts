// Database calls for the DASHBOARD page: totals are counted in the database, not from a page of rows.
import type { Db } from '@/infra/supabase/types'

export type DashboardSummary = {
  total: number
  active: number
  completed: number
  by_module: Record<string, number>
  recent: {
    id: string
    reference: string | null
    module_code: string | null
    status: string | null
    created_at: string
  }[]
}

/** public.fn_dashboard_summary: shipment totals per status and module, plus the 8 newest shipments of the company. */
export async function getDashboardSummary(db: Db, tenant: string): Promise<DashboardSummary | null> {
  const { data } = await db.rpc('fn_dashboard_summary', { p_tenant: tenant })
  return (data as DashboardSummary | null) ?? null
}

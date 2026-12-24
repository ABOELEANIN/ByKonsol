// Database calls for the DASHBOARD page: totals are counted in the database, not from a page of rows.
import { needed, recordOf } from '@/shared/lib/answers'
import type { Db } from '@/infra/supabase/types'

type DashboardSummary = {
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
  // 0 shipments instead of an answer would be a wrong report: the page says that it could not be read
  return recordOf<DashboardSummary>(needed(await db.rpc('fn_dashboard_summary', { p_tenant: tenant })))
}

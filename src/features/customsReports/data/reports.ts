// Database calls for the page CUSTOMS REPORTS (docs/adr/0112).
import type { Db } from '@/infra/supabase/types'

/** public.fn_customs_report: the rows of one report, each a list in the order of its columns in lib/reports.ts; 2,000 at most. */
export const customsReport = (db: Db, code: string, from: string, to: string) =>
  db.rpc('fn_customs_report', { p_code: code, p_from: from, p_to: to })

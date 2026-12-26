// Database call of the report ORDER LINES (/reports/lines).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_lines_report: the lines that fit the filters, a page of them, and the sums of all of them */
export const orderLines = (db: Db, p: Json) => db.rpc('fn_lines_report', { p })

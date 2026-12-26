// Database calls of the page BACKGROUND WORK (tables cst.year_job, cst.cost_job, cst.finance_notice, ops.order_message).
import type { Db } from '@/infra/supabase/types'

/** public.fn_jobs_home: what runs, waits, failed or stands still, only what the person may see */
export const jobsHome = (db: Db) => db.rpc('fn_jobs_home')
/** public.fn_job_step: stops the making of a yearly report, or has it done again */
export const jobStep = (db: Db, id: string, action: 'STOP' | 'AGAIN') => db.rpc('fn_job_step', { p: { id, action } })

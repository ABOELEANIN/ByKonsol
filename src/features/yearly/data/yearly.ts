// Database calls of the page YEARLY RECONCILIATION (schema cst).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_fyr_home: the fiscal years with their periods, reports, steps and what happened. */
export const yearlyHome = (db: Db) => db.rpc('fn_fyr_home')
/** public.fn_fyr_rows: used against accepted, from day to day, before anything is prepared. */
export const reconciled = (db: Db, from: string, to: string) => db.rpc('fn_fyr_rows', { p_from: from, p_to: to })
/** public.fn_fyr_report: one prepared report with its lines, lots, approvals and settlements. */
export const yearlyReport = (db: Db, id: string) => db.rpc('fn_fyr_report', { p_id: id })

/** public.fn_fyr_shares: production orders that used one material from several imports, with their shares. */
export const sharedOrders = (db: Db, from: string, to: string) => db.rpc('fn_fyr_shares', { p_from: from, p_to: to })

export const saveShare = (db: Db, p: Json) => db.rpc('fn_fyr_share_save', { p })
export const shareStep = (db: Db, p: Json) => db.rpc('fn_fyr_share_step', { p })
export const saveYear = (db: Db, p: Json) => db.rpc('fn_fyr_save', { p })
export const savePeriod = (db: Db, p: Json) => db.rpc('fn_fyr_period_save', { p })
export const lockPeriod = (db: Db, id: number, lock: boolean, note: string) =>
  db.rpc('fn_fyr_period_lock', { p_id: id, p_lock: lock, p_note: note })
/** Makes the report at once, or in the background when the year has many production orders: { report } or { job, orders } */
export const makeReport = (db: Db, year: string, note: string) => db.rpc('fn_fyr_report_ask', { p: { year, note } })
export const reportStep = (db: Db, p: Json) => db.rpc('fn_fyr_step', { p })
export const closeYear = (db: Db, year: string, close: boolean, note: string) =>
  db.rpc('fn_fyr_close', { p_year: year, p_close: close, p_note: note })

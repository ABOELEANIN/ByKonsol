// Database calls for periods of customs custody, component certificates and valuation rules (schema cst).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_zone_home: periods, certificates, valuation rules and the lots in the zones of the organization. */
export const zonesHome = (db: Db) => db.rpc('fn_zone_home')

/** public.fn_zone_period_lines: opening, in, out, closing and count of each lot of a period. */
export const periodLines = (db: Db, id: string) => db.rpc('fn_zone_period_lines', { p_period: id })

export const savePeriod = (db: Db, p: Json) => db.rpc('fn_zone_period_save', { p })
export const closePeriod = (db: Db, id: string, reference: string) =>
  db.rpc('fn_zone_period_close', { p_period: id, p_reference: reference })
export const reopenPeriod = (db: Db, id: string, reason: string) =>
  db.rpc('fn_zone_period_reopen', { p_period: id, p_reason: reason })
export const saveCertificate = (db: Db, p: Json) => db.rpc('fn_zone_certificate_save', { p })
export const certificateStep = (db: Db, p: Json) => db.rpc('fn_zone_certificate_step', { p })
export const saveRule = (db: Db, p: Json) => db.rpc('fn_zone_rule_save', { p })
export const saveLicence = (db: Db, p: Json) => db.rpc('fn_zone_licence_save', { p })
export const endRule = (db: Db, id: string, day: string) => db.rpc('fn_zone_rule_end', { p_rule: id, p_last_day: day })

/** public.fn_zone_making: production orders, where each lot is, and goods without an import line. */
export const zoneMaking = (db: Db) => db.rpc('fn_zone_making')
export const saveOrder = (db: Db, p: Json) => db.rpc('fn_zone_order_save', { p })
export const deliverPart = (db: Db, p: Json) => db.rpc('fn_zone_order_part', { p })
export const orderStep = (db: Db, p: Json) => db.rpc('fn_zone_order_step', { p })
export const saveMove = (db: Db, p: Json) => db.rpc('fn_zone_move_save', { p })
export const undoMove = (db: Db, id: number, reason: string) =>
  db.rpc('fn_zone_move_undo', { p_move: id, p_reason: reason })

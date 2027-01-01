// Database calls for the zones (schema cst). Free zones and economic zones have tables and functions of their own
// (docs/adr/0104): each call goes to the set of the page that is open.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'
import type { Zone } from '../lib/zone'

export function zoneData(db: Db, zone: Zone) {
  const free = zone === 'FREE_ZONE'
  return {
    /** Periods, certificates, valuation rules, licences and the lots in this kind of zone */
    home: () => db.rpc(free ? 'fn_zone_home' : 'fn_ez_home'),
    /** Production orders, where each lot is, and goods without an import line */
    making: () => db.rpc(free ? 'fn_zone_making' : 'fn_ez_making'),
    /** Entry permits, approvals, goods outside for a time, fees and what is due */
    register: () => db.rpc(free ? 'fn_zone_register' : 'fn_ez_register'),
    /** Opening, in, out, closing and count of each lot of a period */
    periodLines: (id: string) => db.rpc(free ? 'fn_zone_period_lines' : 'fn_ez_period_lines', { p_period: id }),
    savePeriod: (p: Json) => db.rpc(free ? 'fn_zone_period_save' : 'fn_ez_period_save', { p }),
    closePeriod: (id: string, reference: string) =>
      db.rpc(free ? 'fn_zone_period_close' : 'fn_ez_period_close', { p_period: id, p_reference: reference }),
    reopenPeriod: (id: string, reason: string) =>
      db.rpc(free ? 'fn_zone_period_reopen' : 'fn_ez_period_reopen', { p_period: id, p_reason: reason }),
    saveCertificate: (p: Json) => db.rpc(free ? 'fn_zone_certificate_save' : 'fn_ez_certificate_save', { p }),
    certificateStep: (p: Json) => db.rpc(free ? 'fn_zone_certificate_step' : 'fn_ez_certificate_step', { p }),
    saveRule: (p: Json) => db.rpc(free ? 'fn_zone_rule_save' : 'fn_ez_rule_save', { p }),
    endRule: (id: string, day: string) =>
      db.rpc(free ? 'fn_zone_rule_end' : 'fn_ez_rule_end', { p_rule: id, p_last_day: day }),
    saveLicence: (p: Json) => db.rpc(free ? 'fn_zone_licence_save' : 'fn_ez_licence_save', { p }),
    saveOrder: (p: Json) => db.rpc(free ? 'fn_zone_order_save' : 'fn_ez_order_save', { p }),
    deliverPart: (p: Json) => db.rpc(free ? 'fn_zone_order_part' : 'fn_ez_order_part', { p }),
    orderStep: (p: Json) => db.rpc(free ? 'fn_zone_order_step' : 'fn_ez_order_step', { p }),
    saveMove: (p: Json) => db.rpc(free ? 'fn_zone_move_save' : 'fn_ez_move_save', { p }),
    undoMove: (id: number, reason: string) =>
      db.rpc(free ? 'fn_zone_move_undo' : 'fn_ez_move_undo', { p_move: id, p_reason: reason }),
    saveEntry: (p: Json) => db.rpc(free ? 'fn_zone_entry_save' : 'fn_ez_entry_save', { p }),
    saveApproval: (p: Json) => db.rpc(free ? 'fn_zone_approval_save' : 'fn_ez_approval_save', { p }),
    saveOutside: (p: Json) => db.rpc(free ? 'fn_zone_outside_save' : 'fn_ez_outside_save', { p }),
    saveFee: (p: Json) => db.rpc(free ? 'fn_zone_fee_save' : 'fn_ez_fee_save', { p }),
  }
}

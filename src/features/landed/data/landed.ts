// Database calls for landed cost and the days of containers (schemas goods_services, cst and ops).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_lcm_home: consignments, shipments and the kinds of cost. */
export const landedHome = (db: Db) => db.rpc('fn_lcm_home')
/** public.fn_lcm_file: the goods of one consignment with every part of their cost. */
export const costFile = (db: Db, consignment: string) => db.rpc('fn_lcm_file', { p_consignment: consignment })
/** public.fn_lcm_units: the containers of one shipment, each with its own days. */
export const containers = (db: Db, shipment: string) => db.rpc('fn_lcm_units', { p_shipment: shipment })

/** public.fn_finance_usual_kinds: the kinds of cost an import usually has; those that exist stay as they are. */
export const usualKinds = (db: Db) => db.rpc('fn_finance_usual_kinds')
export const saveKind = (db: Db, p: Json) => db.rpc('fn_lcm_type_save', { p })
export const saveCharge = (db: Db, p: Json) => db.rpc('fn_lcm_charge_save', { p })
export const reverseCharge = (db: Db, id: number, reason: string) =>
  db.rpc('fn_lcm_charge_reverse', { p_id: id, p_reason: reason })
export const divideAgain = (db: Db, consignment: string) => db.rpc('fn_lcm_recalculate', { p_consignment: consignment })
export const saveContainer = (db: Db, p: Json) => db.rpc('fn_lcm_unit_save', { p })

/** public.fn_lcm_packing_save: packages, order and containers of a lot; its costs are divided again. */
export const savePacking = (db: Db, p: Json) => db.rpc('fn_lcm_packing_save', { p })
/** public.fn_lcm_days_save: the container days of a shipment become a cost of its consignments. */
export const saveDays = (db: Db, p: Json) => db.rpc('fn_lcm_days_save', { p })
export const savePrice = (db: Db, p: Json) => db.rpc('fn_lcm_price_save', { p })
export const deletePrice = (db: Db, id: string) => db.rpc('fn_lcm_price_delete', { p_id: id })
/** public.fn_lcm_price_use: works out a price of a contract for a consignment and adds it as a cost. */
export const takePrice = (db: Db, p: Json) => db.rpc('fn_lcm_price_use', { p })
/** public.fn_bills: what service providers billed, beside what their contract gives. */
export const bills = (db: Db) => db.rpc('fn_bills')
/** public.fn_bill_save: a bill that fits the contract becomes an actual cost at once. */
export const saveBill = (db: Db, p: Json) => db.rpc('fn_bill_save', { p })
/** public.fn_bill_step: accept, dispute, agree on an amount, withdraw. */
export const billStep = (db: Db, id: string, action: string, p: Json) =>
  db.rpc('fn_bill_step', { p_id: id, p_action: action, p })
/** public.fn_lcm_report: every lot received between two days, with what it cost. */
export const costReport = (db: Db, from: string, to: string) => db.rpc('fn_lcm_report', { p_from: from, p_to: to })

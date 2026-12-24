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

export const saveKind = (db: Db, p: Json) => db.rpc('fn_lcm_type_save', { p })
export const saveCharge = (db: Db, p: Json) => db.rpc('fn_lcm_charge_save', { p })
export const reverseCharge = (db: Db, id: number, reason: string) =>
  db.rpc('fn_lcm_charge_reverse', { p_id: id, p_reason: reason })
export const divideAgain = (db: Db, consignment: string) => db.rpc('fn_lcm_recalculate', { p_consignment: consignment })
export const saveContainer = (db: Db, p: Json) => db.rpc('fn_lcm_unit_save', { p })

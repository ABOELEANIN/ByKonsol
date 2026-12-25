// Database calls for the approved orders of a shipment. Each function returns the Supabase query unchanged
// (docs/adr/0006-data-access.md).
import type { Db } from '@/infra/supabase/types'

/** public.fn_shipment_order_choices: the open, approved orders a shipment of this module can start from. */
export const orderChoices = (db: Db, module: string) => db.rpc('fn_shipment_order_choices', { p_module: module })

/** public.fn_shipment_orders: the orders of one shipment, with their approval. */
export const shipmentOrders = (db: Db, id: string) => db.rpc('fn_shipment_orders', { p_shipment: id })

/** public.fn_shipment_orders_save: the whole list of a shipment's orders. */
export const saveShipmentOrders = (db: Db, id: string, orders: string[]) =>
  db.rpc('fn_shipment_orders_save', { p_shipment: id, p_orders: orders })

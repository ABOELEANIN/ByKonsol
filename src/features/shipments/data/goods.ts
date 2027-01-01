// Database calls for the lines of approved orders and the goods of a shipment (ops.shipment_line, ops.shipment_line_event).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_order_queue: lines of approved orders, what is still free of each, or why nothing of it may go. */
export const orderQueue = (db: Db, p: Json) => db.rpc('fn_order_queue', { p })

/** public.fn_shipment_from_orders: creates and starts a shipment with these goods, or nothing at all. Gives its id. */
export const shipmentFromOrders = (db: Db, p: Json) => db.rpc('fn_shipment_from_orders', { p })

// ---- the other side: a vendor or customer that asks for goods of orders issued to it (docs/adr/0044)
/** public.fn_issued_choices: the organizations whose approved orders issued to mine still have free goods. */
export const issuedChoices = (db: Db) => db.rpc('fn_issued_choices')

/** public.fn_issued_queue: the free lines of these orders, without prices; the same answer as fn_order_queue. */
export const issuedQueue = (db: Db, p: Json) => db.rpc('fn_issued_queue', { p })

/** public.fn_issued_request: creates and starts a shipping request in the organization that issued the orders. Gives its id. */
export const issuedRequest = (db: Db, p: Json) => db.rpc('fn_issued_request', { p })

/** public.fn_issued_goods: the goods of a request that my organization created there. */
export const issuedGoods = (db: Db, id: string) => db.rpc('fn_issued_goods', { p_shipment: id })

/** public.fn_shipment_start_choices: the kinds of shipment this person may create, and the vendors and customers with free goods, as seen from one own site. */
export const startChoices = (db: Db, site?: string) => db.rpc('fn_shipment_start_choices', { p_site: site })

/** public.fn_can_create_shipments: Purchasing creates inbound shipments, Sales outbound ones, managers both. */
export const mayCreateShipments = (db: Db, kind: 'PO' | 'SO') => db.rpc('fn_can_create_shipments', { p_kind: kind })

/** public.fn_shipment_goods: the goods of one shipment, their steps, and what holds the shipment. */
export const shipmentGoods = (db: Db, id: string) => db.rpc('fn_shipment_goods', { p_shipment: id })

/** public.fn_order_ship: how much of an order line goes with a shipment; 0 takes it off. */
export const putGoods = (db: Db, line: string, shipment: string, qty: number) =>
  db.rpc('fn_order_ship', { p_line: line, p_shipment: shipment, p_qty: qty })

/** public.fn_line_step_save: goods picked, packed, sent, delivered or sent back; or one of these taken back. */
export const saveStep = (db: Db, p: Json) => db.rpc('fn_line_step_save', { p })

/** public.fn_movement_incidents: goods of a shipment that left while they were held. */
export const incidentsOf = (db: Db, shipment: string) => db.rpc('fn_movement_incidents', { p_shipment: shipment })

/** public.fn_movement_incident_settle: how another person than the one who wrote it down settled it. */
export const settleIncident = (db: Db, p: Json) => db.rpc('fn_movement_incident_settle', { p })

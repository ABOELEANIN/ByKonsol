// Database calls for the quantities of a purchase order (ops.order_confirmation, ops.shipment_line, ops.made_for).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_order_progress: each line from the order to the bill. */
export const orderProgress = (db: Db, order: string) => db.rpc('fn_order_progress', { p_order: order })
/** public.fn_order_confirm: what the supplier confirmed, or a confirmation that is withdrawn. */
export const confirmLine = (db: Db, p: Json) => db.rpc('fn_order_confirm', { p })
/** public.fn_order_ship: how much of a line goes with a shipment; 0 takes it off. */
export const shipLine = (db: Db, line: string, shipment: string, qty: number) =>
  db.rpc('fn_order_ship', { p_line: line, p_shipment: shipment, p_qty: qty })
/** public.fn_order_made_for: for which sales order lines a line is bought (ops.made_for), always the whole split. */
export const madeForLine = (db: Db, line: string, rows: { so_line_id: string; qty: string }[]) =>
  db.rpc('fn_order_made_for', { p: { line_id: line, rows } })

// The shipments of one status (docs/adr/0006-data-access.md, docs/adr/0054).
import type { Db } from '@/infra/supabase/types'
import type { BoardQuery } from '../lib/board'
import type { ToShipQuery } from '../lib/toShip'

/** public.fn_shipment_board: how many shipments each status has, and those of one of them; without a tab, of the first that has any */
export const shipmentBoard = (db: Db, q: Partial<BoardQuery>) =>
  db.rpc('fn_shipment_board', {
    ...{ p_tab: q.tab || undefined, p_module: q.module || undefined, p_search: q.search || undefined, p_page: q.page },
    p_mot: q.mot || undefined,
  })

/** public.fn_orders_to_ship: how many approved orders with goods still to ship each readiness group has, and those of one group */
export const ordersToShip = (db: Db, q: Partial<ToShipQuery>, group?: string, page = 1) =>
  db.rpc('fn_orders_to_ship', {
    ...{ p_group: group, p_module: q.module || undefined, p_search: q.search || undefined, p_page: page },
  })

/** public.fn_order_ready_save: the readiness day of one order; null takes it away */
export const saveReadyDay = (db: Db, order: string, day: string | null) =>
  db.rpc('fn_order_ready_save', { p_order: order, p_ready_on: day })

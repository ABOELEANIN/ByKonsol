// The shipments of one status (docs/adr/0006-data-access.md, docs/adr/0054).
import type { Db } from '@/infra/supabase/types'
import type { BoardQuery } from '../lib/board'

/** public.fn_shipment_board: how many shipments each status has, and those of one of them; without a tab, of the first that has any */
export const shipmentBoard = (db: Db, q: Partial<BoardQuery>) =>
  db.rpc('fn_shipment_board', {
    ...{ p_tab: q.tab || undefined, p_module: q.module || undefined, p_search: q.search || undefined, p_page: q.page },
  })

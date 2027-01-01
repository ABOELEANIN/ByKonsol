import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_bwh_home: the warehouses (cst.warehouse), the goods in them with every place they had (cst.warehouse_stay), and the counts (cst.warehouse_count) */
export const bondedHome = (db: Db) => db.rpc('fn_bwh_home')
export const saveWarehouse = (db: Db, p: Json) => db.rpc('fn_bwh_save', { p })
export const placeGoods = (db: Db, p: Json) => db.rpc('fn_bwh_place', { p })
/** Starts, saves, closes or deletes a count, and keeps the decision of customs about a difference */
export const countStep = (db: Db, p: Json) => db.rpc('fn_bwh_count', { p })

// Database calls of the page CUSTOMS FILES (schema cst).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_file_home: every customs file of the organization with its state and what comes next. */
export const filesHome = (db: Db) => db.rpc('fn_file_home')
/** public.fn_file_get: one file with the routes that fit, its checklist, the facts of customs, modules, papers and history. */
export const fileOf = (db: Db, id: string) => db.rpc('fn_file_get', { p_file: id })
/** public.fn_file_shipment: the shipment of a file as it is now; the file keeps no copy. */
export const fileShipment = (db: Db, id: string) => db.rpc('fn_file_shipment', { p_file: id })
/** public.fn_file_rules: every route with its sources and its answer for each purpose. */
export const fileRules = (db: Db) => db.rpc('fn_file_rules')

export const saveMovement = (db: Db, p: Json) => db.rpc('fn_file_answer', { p })
export const chooseRoute = (db: Db, p: Json) => db.rpc('fn_file_choose', { p })
export const saveItem = (db: Db, p: Json) => db.rpc('fn_file_item_save', { p })
/** public.fn_transfer_approve: what each zone approved of a transfer between two zones, before the declaration. */
export const approveTransfer = (db: Db, p: Json) => db.rpc('fn_transfer_approve', { p })
/** public.fn_zone_permit_save: the permit of the zone authority, before the declaration. */
export const savePermit = (db: Db, p: Json) => db.rpc('fn_zone_permit_save', { p })
/** public.fn_file_whole_save: the part of a declaration, goods that never come, a container that waits or leaves earlier. */
export const saveWhole = (db: Db, p: Json) => db.rpc('fn_file_whole_save', { p })
export const saveCheck = (db: Db, p: Json) => db.rpc('fn_data_check_save', { p })
export const saveFact = (db: Db, p: Json) => db.rpc('fn_file_event_save', { p })
export const fileStep = (db: Db, p: Json) => db.rpc('fn_file_step', { p })

/** public.fn_customs_profile: what the company is, and what customs and the authorities allow it. */
export const profileOf = (db: Db, lang: string) => db.rpc('fn_customs_profile', { p_lang: lang })
export const saveProfile = (db: Db, p: Json) => db.rpc('fn_customs_profile_save', { p })

/** public.fn_file_goods: the goods of a file, what it takes from other files, and what it can still take. */
export const goodsOf = (db: Db, id: string) => db.rpc('fn_file_goods', { p_file: id })
/** public.fn_file_stock: everything that is still under customs control, the nearest last day first. */
export const openGoods = (db: Db) => db.rpc('fn_file_stock')
/** public.fn_file_next: the same shipment gets another file, for goods that leave a warehouse, store or shop later. */
export const nextFile = (db: Db, id: string) => db.rpc('fn_file_next', { p_file: id })
export const saveLot = (db: Db, p: Json) => db.rpc('fn_file_lot_save', { p })
export const saveMove = (db: Db, p: Json) => db.rpc('fn_file_move_save', { p })

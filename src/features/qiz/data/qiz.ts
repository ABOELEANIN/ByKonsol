// Database calls for factories in qualified zones, their periods and rules (schema cst).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.fn_qiz_home: factories, rules, periods with their results, and released exports that no period has yet. */
export const qizHome = (db: Db) => db.rpc('fn_qiz_home')

/** public.fn_qiz_entries: the exports and purchases of a period, and whether each one counts. */
export const qizEntries = (db: Db, period: string) => db.rpc('fn_qiz_entries', { p_period: period })

export const saveFacility = (db: Db, p: Json) => db.rpc('fn_qiz_facility_save', { p })
export const saveRule = (db: Db, p: Json) => db.rpc('fn_qiz_rule_save', { p })
export const savePeriod = (db: Db, p: Json) => db.rpc('fn_qiz_period_save', { p })
export const saveEntry = (db: Db, p: Json) => db.rpc('fn_qiz_entry_save', { p })
export const saveProduct = (db: Db, p: Json) => db.rpc('fn_qiz_product_save', { p })
export const saveAddress = (db: Db, p: Json) => db.rpc('fn_qiz_address_save', { p })
/** public.fn_qiz_invoices_save: all invoices of an export, from the factory to the importer, in their order. */
export const saveInvoices = (db: Db, p: Json) => db.rpc('fn_qiz_invoices_save', { p })
/** public.fn_qiz_check_save: one answer to one question of an export; the older answers stay. */
export const saveCheck = (db: Db, p: Json) => db.rpc('fn_qiz_check_save', { p })
export const removeEntry = (db: Db, id: string) => db.rpc('fn_qiz_entry_remove', { p_id: id })
export const closePeriod = (db: Db, id: string, note: string) =>
  db.rpc('fn_qiz_period_close', { p_period: id, p_note: note })
export const reopenPeriod = (db: Db, id: string, reason: string) =>
  db.rpc('fn_qiz_period_reopen', { p_period: id, p_reason: reason })

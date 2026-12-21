// Database calls for freight quotations and the rate comparison.
import type { TablesInsert } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.quotations: adds a quotation. */
export const addQuotation = (db: Db, row: TablesInsert<'quotations'>) => db.from('quotations').insert(row)

/** public.quotations: marks one quotation SELECTED and every other one of the shipment NOT_SELECTED. */
export async function selectQuotation(db: Db, shipmentId: string, quotationId: string) {
  await db.from('quotations').update({ status: 'NOT_SELECTED' }).eq('shipment_id', shipmentId)
  return db.from('quotations').update({ status: 'SELECTED' }).eq('id', quotationId)
}

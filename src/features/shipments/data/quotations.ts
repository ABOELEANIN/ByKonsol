// Database calls for freight quotations and the rate comparison.
import type { TablesInsert } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** public.quotations: adds a quotation. */
export const addQuotation = (db: Db, row: TablesInsert<'quotations'>) => db.from('quotations').insert(row).select('id')

/** public.quotations: marks one quotation SELECTED and every other one of the shipment NOT_SELECTED. */
export async function selectQuotation(db: Db, shipmentId: string, quotationId: string) {
  // the new one first: when it is refused, the choice made before stays
  const chosen = await db.from('quotations').update({ status: 'SELECTED' }).eq('id', quotationId).select('id')
  if (chosen.error || !chosen.data.length) return chosen
  const { error } = await db
    .from('quotations')
    .update({ status: 'NOT_SELECTED' })
    .eq('shipment_id', shipmentId)
    // the quotes of a tender are selected by the approval of its comparison
    .is('tender_id', null)
    .neq('id', quotationId)
  return { error, data: chosen.data }
}

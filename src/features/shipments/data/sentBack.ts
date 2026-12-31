// Database call for what Customs sent back to Logistics (cst.data_check).
import type { Db } from '@/infra/supabase/types'

/** public.fn_shipment_sent_back: papers, numbers and HS codes of the shipment that Customs sent back, with the reason. */
export const sentBack = (db: Db, shipment: string) => db.rpc('fn_shipment_sent_back', { p_shipment: shipment })

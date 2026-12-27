// Database calls of STEP 3: loading shipping requests on a shipment (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_can_plan_shipments: whether this person plans and creates shipments, as the Logistics team does. */
export const mayPlanShipments = (db: Db) => db.rpc('fn_can_plan_shipments')

/** public.fn_load_choices: the open shipping requests, the equipment of each mode, and what waits for a decision. */
export const loadChoices = (db: Db) => db.rpc('fn_load_choices')

/** public.fn_load: requests that are put on one shipment, with the offers of their service providers. */
export const loadOf = (db: Db, id: string) => db.rpc('fn_load', { p_load: id })

/** public.fn_shipment_load: the requests and equipment of a shipment, or where a request is loaded. */
export const shipmentLoad = (db: Db, shipment: string) => db.rpc('fn_shipment_load', { p_shipment: shipment })

/** public.fn_shipment_bl_save: the bill of lading of a shipment, filled in by the Logistics team. */
export const saveBill = (db: Db, shipment: string, p: Json) =>
  db.rpc('fn_shipment_bl_save', { p_shipment: shipment, p })

/** public.fn_load_submit: one service provider gives the number at once; several go to the Logistics Manager or Director. */
export const submitLoad = (db: Db, p: Json) => db.rpc('fn_load_submit', { p })

/** public.fn_load_decide: a manager assigns one service provider, or refuses. */
export const decideLoad = (db: Db, args: RpcArgs<'fn_load_decide'>) => db.rpc('fn_load_decide', args)

/** public.fn_load_step: the Logistics team submits after the decision, or takes the requests off. */
export const stepLoad = (db: Db, id: string, action: 'SUBMIT' | 'CANCEL') =>
  db.rpc('fn_load_step', { p_load: id, p_action: action })

/** /api/shipments/load: the e-mail to the Logistics Manager and Director; whether it went to anyone. */
export async function mailLoad(id: string): Promise<boolean> {
  try {
    const answer = await fetch('/api/shipments/load', {
      ...{ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ load: id }) },
    })
    return answer.ok && ((await answer.json()) as { sent: number }).sent > 0
  } catch {
    return false
  }
}

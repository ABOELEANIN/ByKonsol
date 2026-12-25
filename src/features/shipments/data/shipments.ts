// Database calls for shipments and their steps. Components call these instead of .rpc() / .from()
// (docs/adr/0006-data-access.md). Each function returns the Supabase query unchanged.
import type { Enums, TablesInsert, TablesUpdate } from '@/infra/supabase/database.types'
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.templates: the active processes for a module, the organization's own and the recommended one, recommended first. */
export const findProcess = (db: Db, tenantId: string, moduleCode: string) =>
  db
    .from('templates')
    .select('id, tenant_id, module_id, modules!inner(code)')
    .eq('modules.code', moduleCode as Enums<'module_code'>)
    .eq('is_active', true)
    .or(`tenant_id.eq.${tenantId},is_default.eq.true`)
    .order('is_default', { ascending: false })
    .order('created_at')

/** public.shipments: creates a shipment. */
export const createShipment = (db: Db, row: TablesInsert<'shipments'>) =>
  db.from('shipments').insert(row).select('id, template_id').single()

/** public.fn_shipment_start: opens the first steps (or all steps when the process has no workflow). */
export const startShipment = (db: Db, shipmentId: string) => db.rpc('fn_shipment_start', { p_shipment: shipmentId })

/** public.fn_shipment_journey_save: ship or flight, ports and dates of a shipment (My MAP shows it from these). */
export const saveJourney = (db: Db, args: RpcArgs<'fn_shipment_journey_save'>) =>
  db.rpc('fn_shipment_journey_save', args)

/** public.fn_shipment_courier_save: courier and tracking number of a shipment. */
export const saveCourier = (db: Db, args: RpcArgs<'fn_shipment_courier_save'>) =>
  db.rpc('fn_shipment_courier_save', args)

/** public.fn_shipment_port_days_save: free days, storage, their prices, and when goods and empty containers left. */
export const savePortDays = (db: Db, args: RpcArgs<'fn_shipment_port_days_save'>) =>
  db.rpc('fn_shipment_port_days_save', args)

/** public.fn_shipment_file_close: closes the file of a shipment when nothing is open, or opens it again with a reason. */
export const closeShipmentFile = (db: Db, args: RpcArgs<'fn_shipment_file_close'>) =>
  db.rpc('fn_shipment_file_close', args)

/** public.shipments: sets the shipment status; no row back: it was not allowed. */
export const setShipmentStatus = (db: Db, shipmentId: string, status: TablesUpdate<'shipments'>['status']) =>
  db.from('shipments').update({ status }).eq('id', shipmentId).select('id')

/** public.fn_set_my_step_status: checks the person, the workflow and the answer, then sets the status and its times. */
export const setStepStatus = (db: Db, stepId: string, status: Enums<'step_status'>) =>
  db.rpc('fn_set_my_step_status', { p_ss: stepId, p_status: status })

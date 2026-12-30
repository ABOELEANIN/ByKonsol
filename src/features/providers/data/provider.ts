// The portals of the logistics service providers (docs/adr/0079). Each returns the query unchanged; the database decides who may see and do what.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_provider_home: the jobs of one kind of my organization, and its invoices for those who may see money. */
export const providerHome = (db: Db, kind: string) => db.rpc('fn_provider_home', { p_kind: kind })

/** public.fn_provider_job: one job with its steps, trips, costs and invoices. */
export const providerJob = (db: Db, id: string) => db.rpc('fn_provider_job', { p_job: id })

/** public.fn_provider_job_answer: accepts or refuses a job; a refusal says why. */
export const answerJob = (db: Db, args: RpcArgs<'fn_provider_job_answer'>) => db.rpc('fn_provider_job_answer', args)

/** public.fn_provider_job_save: the own reference, note and responsible person. */
export const saveJob = (db: Db, args: RpcArgs<'fn_provider_job_save'>) => db.rpc('fn_provider_job_save', args)

/** public.fn_provider_job_step: a step that was done, with its moment and paper number. */
export const saveStep = (db: Db, args: RpcArgs<'fn_provider_job_step'>) => db.rpc('fn_provider_job_step', args)

/** public.fn_provider_job_step_undo: takes a step back, with the reason. */
export const undoStep = (db: Db, args: RpcArgs<'fn_provider_job_step_undo'>) =>
  db.rpc('fn_provider_job_step_undo', args)

/** public.fn_provider_job_finish: finishes a job, or opens it again. */
export const finishJob = (db: Db, args: RpcArgs<'fn_provider_job_finish'>) => db.rpc('fn_provider_job_finish', args)

/** public.fn_provider_fleet: the trucks and drivers of my organization. */
export const providerFleet = (db: Db) => db.rpc('fn_provider_fleet')
export const saveTruck = (db: Db, args: RpcArgs<'fn_provider_truck_save'>) => db.rpc('fn_provider_truck_save', args)
export const saveDriver = (db: Db, args: RpcArgs<'fn_provider_driver_save'>) => db.rpc('fn_provider_driver_save', args)

/** public.fn_provider_trip_save: a trip of a trucking job, planned, loaded and delivered. */
export const saveTrip = (db: Db, args: RpcArgs<'fn_provider_trip_save'>) => db.rpc('fn_provider_trip_save', args)
export const dropTrip = (db: Db, args: RpcArgs<'fn_provider_trip_drop'>) => db.rpc('fn_provider_trip_drop', args)

/** public.fn_provider_cost_save: what a job costs the service provider itself. */
export const saveCost = (db: Db, args: RpcArgs<'fn_provider_cost_save'>) => db.rpc('fn_provider_cost_save', args)
export const dropCost = (db: Db, args: RpcArgs<'fn_provider_cost_drop'>) => db.rpc('fn_provider_cost_drop', args)

/** public.fn_provider_invoice: one invoice, for its service provider and, once it is sent, for its customer. */
export const providerInvoice = (db: Db, id: string) => db.rpc('fn_provider_invoice', { p_invoice: id })

/** public.fn_provider_to_invoice: the jobs of one customer with their agreed prices and the money paid out. */
export const toInvoice = (db: Db, args: RpcArgs<'fn_provider_to_invoice'>) => db.rpc('fn_provider_to_invoice', args)
export const saveInvoice = (db: Db, args: RpcArgs<'fn_provider_invoice_save'>) =>
  db.rpc('fn_provider_invoice_save', args)
export const sendInvoice = (db: Db, args: RpcArgs<'fn_provider_invoice_send'>) =>
  db.rpc('fn_provider_invoice_send', args)
export const dropInvoice = (db: Db, args: RpcArgs<'fn_provider_invoice_drop'>) =>
  db.rpc('fn_provider_invoice_drop', args)

/** public.fn_provider_invoice_cancel: cancels an invoice; its lines go to a new draft, whose id comes back. */
export const cancelInvoice = (db: Db, args: RpcArgs<'fn_provider_invoice_cancel'>) =>
  db.rpc('fn_provider_invoice_cancel', args)
export const savePayment = (db: Db, args: RpcArgs<'fn_provider_payment_save'>) =>
  db.rpc('fn_provider_payment_save', args)
export const undoPayment = (db: Db, args: RpcArgs<'fn_provider_payment_undo'>) =>
  db.rpc('fn_provider_payment_undo', args)

/** public.fn_provider_bills: the invoices that service providers sent to my organization. */
export const providerBills = (db: Db) => db.rpc('fn_provider_bills')

/** public.fn_provider_bill_decide: accepts or disputes an invoice; a dispute says why. */
export const decideBill = (db: Db, args: RpcArgs<'fn_provider_bill_decide'>) => db.rpc('fn_provider_bill_decide', args)

/** public.fn_shipment_work: who does what on a shipment, and to whom the clearance and trucking can be given. */
export const shipmentWork = (db: Db, id: string) => db.rpc('fn_shipment_work', { p_shipment: id })
export const giveWork = (db: Db, args: RpcArgs<'fn_shipment_work_give'>) => db.rpc('fn_shipment_work_give', args)

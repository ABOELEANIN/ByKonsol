// Database calls for shipments and their steps. Components call these instead of .rpc() / .from()
// (docs/adr/0006-data-access.md). Each function returns the Supabase query unchanged.
import type { Enums, Json, TablesUpdate } from '@/infra/supabase/database.types'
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

/** public.fn_shipment_booking_save: the Logistics team corrects the booking and enters the actual dates (My MAP shows them). */
export const saveBooking = (db: Db, args: RpcArgs<'fn_shipment_booking_save'>) =>
  db.rpc('fn_shipment_booking_save', args)

/** public.fn_booking_send: asks the service provider for a booking, with the details or blank. */
export const sendBooking = (db: Db, args: RpcArgs<'fn_booking_send'>) => db.rpc('fn_booking_send', args)

/** public.fn_booking_answer: the answer of the service provider, or of the Logistics team for it. */
export const answerBooking = (db: Db, args: RpcArgs<'fn_booking_answer'>) => db.rpc('fn_booking_answer', args)

/** public.fn_booking_acid_save: the ACID number of each shipper, before a booking is requested. */
export const saveAcids = (db: Db, args: RpcArgs<'fn_booking_acid_save'>) => db.rpc('fn_booking_acid_save', args)

/** public.fn_acid_exemption_save: no ACID is required, with the reason and the paper; or this is taken back. */
export const saveAcidExemption = (db: Db, args: RpcArgs<'fn_acid_exemption_save'>) =>
  db.rpc('fn_acid_exemption_save', args)

/** public.fn_customs_option_ask: the customs regime that Logistics asks for; an empty one takes it back. */
export const askCustomsOption = (db: Db, p: Json) => db.rpc('fn_customs_option_ask', { p })

/** public.fn_shipment_authorize: Customs authorizes an import before its booking, or takes this back. */
export const authorizeShipment = (db: Db, p: Json) => db.rpc('fn_shipment_authorize', { p })

/** public.fn_hs_accepted_save: the HS code customs accepted for a line of an ICD, or the decision about a dispute. */
export const saveHsAccepted = (db: Db, p: Json) => db.rpc('fn_hs_accepted_save', { p })

/** public.fn_shipment_record_save: a line of the packing list, a valuation, an answer of an authority, an inspection, an accepted value or a dispute. */
export const saveRecord = (db: Db, p: Json) => db.rpc('fn_shipment_record_save', { p })

/** public.fn_booking_ucrd_save: the UCRD number of goods that leave Egypt, before a booking is requested. */
export const saveUcrd = (db: Db, args: RpcArgs<'fn_booking_ucrd_save'>) => db.rpc('fn_booking_ucrd_save', args)

/** public.fn_booking_ucrd_status: the number is requested, waits for an approval, or is cancelled. */
export const saveUcrdStatus = (db: Db, args: RpcArgs<'fn_booking_ucrd_status'>) =>
  db.rpc('fn_booking_ucrd_status', args)

/** public.fn_booking_step: a step until the goods are on board is done on a day, or not done yet (no day). */
export const bookingStep = (db: Db, shipment: string, code: string, on: string | null) =>
  db.rpc('fn_booking_step', { p_shipment: shipment, p_code: code, p_on: on as string })

/** public.fn_booking_containers_save: the number, seal and weights of every container, by the service provider or the Logistics team. */
export const saveContainers = (db: Db, args: RpcArgs<'fn_booking_containers_save'>) =>
  db.rpc('fn_booking_containers_save', args)

/** public.fn_booking_draft_decide: the Logistics team approves the draft of a bill, or says what has to be corrected. */
export const decideDraft = (db: Db, args: RpcArgs<'fn_booking_draft_decide'>) => db.rpc('fn_booking_draft_decide', args)

const papers = (db: Db) => db.storage.from('documents')
/** Puts the file in the folder of the sender (bucket documents), then public.fn_booking_draft: it is the draft of this bill now. */
export async function sendDraft(db: Db, folder: string, bill: string, file: File) {
  const path = `${folder}/bookings/${bill}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, '_')}`
  const put = await papers(db).upload(path, file, { contentType: file.type || undefined })
  if (put.error) return { data: null, error: put.error }
  return db.rpc('fn_booking_draft', { p_bill: bill, p_path: path, p_name: file.name })
}
/** Puts the paper of the customs broker in the folder of the organization; `path` goes along with the release. */
export async function putReleasePaper(db: Db, folder: string, shipment: string, file: File) {
  const path = `${folder}/releases/${shipment}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, '_')}`
  const put = await papers(db).upload(path, file, { contentType: file.type || undefined })
  return { path, error: put.error }
}
/** public.fn_shipment_release_save: the release by customs in an organization without the Customs module. */
export const saveRelease = (db: Db, args: RpcArgs<'fn_shipment_release_save'>) =>
  db.rpc('fn_shipment_release_save', args)

/** public.fn_export_record_save: the released export declaration in an organization without the Customs module. */
export const saveExportRecord = (db: Db, args: RpcArgs<'fn_export_record_save'>) =>
  db.rpc('fn_export_record_save', args)
/** public.fn_shipment_capacity: the import or export capacity of a FIN or FOU, and what else can be chosen. */
export const shipmentCapacity = (db: Db, id: string) => db.rpc('fn_shipment_capacity', { p_shipment: id })
/** public.fn_shipment_scenario: why the goods of an export leave; empty for the other flows. */
export const shipmentScenario = (db: Db, id: string) => db.rpc('fn_shipment_scenario', { p_shipment: id })
/** public.fn_shipment_scenario_save */
export const saveScenario = (db: Db, args: RpcArgs<'fn_shipment_scenario_save'>) =>
  db.rpc('fn_shipment_scenario_save', args)
/** public.fn_shipment_capacity_save */
export const saveCapacity = (db: Db, args: RpcArgs<'fn_shipment_capacity_save'>) =>
  db.rpc('fn_shipment_capacity_save', args)
/** A link to the file of a draft that works for 5 minutes. */
export const draftUrl = (db: Db, path: string) => papers(db).createSignedUrl(path, 300)

/** /api/shipments/booking: the e-mail of a booking request, and whether it went to anyone; the request stands in the portal anyway. */
export async function mailBooking(shipment: string): Promise<boolean> {
  try {
    const answer = await fetch('/api/shipments/booking', {
      ...{ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ shipment }) },
    })
    return answer.ok && ((await answer.json()) as { sent: number }).sent > 0
  } catch {
    return false
  }
}

/** public.fn_shipment_courier_save: courier and tracking number of a shipment. */
export const saveCourier = (db: Db, args: RpcArgs<'fn_shipment_courier_save'>) =>
  db.rpc('fn_shipment_courier_save', args)

/** public.fn_shipment_dates_save: corrects the dates that lead to the status; an empty one is taken away */
export const saveStatusDates = (db: Db, args: RpcArgs<'fn_shipment_dates_save'>) =>
  db.rpc('fn_shipment_dates_save', args)

/** public.fn_shipment_port_days_save: free days, storage, their prices, and when goods and empty containers left. */
export const savePortDays = (db: Db, args: RpcArgs<'fn_shipment_port_days_save'>) =>
  db.rpc('fn_shipment_port_days_save', args)

/** public.fn_shipment_file_close: closes the file of a shipment when nothing is open, or opens it again with a reason. */
export const closeShipmentFile = (db: Db, args: RpcArgs<'fn_shipment_file_close'>) =>
  db.rpc('fn_shipment_file_close', args)

/** public.fn_shipment_plan_save: THE PLAN of a shipment, and the usual route of its vendor or customer when asked. */
export const savePlan = (db: Db, args: RpcArgs<'fn_shipment_plan_save'>) => db.rpc('fn_shipment_plan_save', args)

/** public.fn_shipment_services_save: THE SERVICE of a shipment, all the services it needs by their key. */
export const saveServices = (db: Db, args: RpcArgs<'fn_shipment_services_save'>) =>
  db.rpc('fn_shipment_services_save', args)

/** public.fn_shipment_rates_save: the contract, tariff or spot quote of each service of one shipment. */
export const saveRates = (db: Db, args: RpcArgs<'fn_shipment_rates_save'>) => db.rpc('fn_shipment_rates_save', args)

/** public.fn_tender_create: a tender with its number, for up to five service providers. */
export const createTender = (db: Db, args: RpcArgs<'fn_tender_create'>) => db.rpc('fn_tender_create', args)

/** public.fn_tender_cancel */
export const cancelTender = (db: Db, args: RpcArgs<'fn_tender_cancel'>) => db.rpc('fn_tender_cancel', args)

/** public.fn_tender_send: the request goes to the service providers of the tender. */
export const sendTender = (db: Db, args: RpcArgs<'fn_tender_send'>) => db.rpc('fn_tender_send', args)

/** public.fn_tender_compare_send: one offer of a tender goes to the Logistics Manager or Director for approval. */
export const sendComparison = (db: Db, args: RpcArgs<'fn_tender_compare_send'>) =>
  db.rpc('fn_tender_compare_send', args)

/** public.fn_tender_decide: approves or refuses it. */
export const decideComparison = (db: Db, args: RpcArgs<'fn_tender_decide'>) => db.rpc('fn_tender_decide', args)

/** /api/shipments/tender: the e-mail of a request. Gives the service providers it went to; the request stands in the portal anyway. */
export async function mailTender(shipment: string, tender: string): Promise<string[]> {
  try {
    const answer = await fetch('/api/shipments/tender', {
      ...{
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ shipment, tender }),
      },
    })
    return answer.ok ? ((await answer.json()) as { sent: string[] }).sent : []
  } catch {
    return []
  }
}

/** /api/shipments/comparison: the e-mail to the Logistics Manager and Director; whether it went to anyone. */
export async function mailComparison(tender: string): Promise<boolean> {
  try {
    const answer = await fetch('/api/shipments/comparison', {
      ...{ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tender }) },
    })
    return answer.ok && ((await answer.json()) as { sent: number }).sent > 0
  } catch {
    return false
  }
}

/** public.fn_tender_quote_submit: a service provider answers a request, once and complete. */
export const submitQuote = (db: Db, args: RpcArgs<'fn_tender_quote_submit'>) => db.rpc('fn_tender_quote_submit', args)

/** public.fn_shipment_filing_places: where the declaration of a shipment can be filed. */
export const filingPlaces = (db: Db, args: RpcArgs<'fn_shipment_filing_places'>) =>
  db.rpc('fn_shipment_filing_places', args)

/** public.shipments: sets the shipment status; no row back: it was not allowed. */
export const setShipmentStatus = (db: Db, shipmentId: string, status: TablesUpdate<'shipments'>['status']) =>
  db.from('shipments').update({ status }).eq('id', shipmentId).select('id')

/** public.fn_set_my_step_status: checks the person, the workflow and the answer, then sets the status and its times. */
export const setStepStatus = (db: Db, stepId: string, status: Enums<'step_status'>) =>
  db.rpc('fn_set_my_step_status', { p_ss: stepId, p_status: status })

// Reads the shipment URL pages (server components) make before they render: the list, one shipment,
// its steps, tools, quotations and checks. Pages call these instead of .from()/.rpc()
// (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db } from '@/infra/supabase/types'

/** A process step with its phase, as embedded in a shipment step (the generated types miss steps -> phases). */
export type StepDef = {
  id: string
  name: string
  position: number
  is_external: boolean | null
  sla_hours: number | null
  tool_type: string | null
  phase_id: string
  phases: { id: string; name: string; position: number } | null
}

/** One line of a quotation (public.quotations.rate_lines). */
type RateLine = { type: string; desc?: string; amount: number | string | null }
/** public.fn_shipments_shared_with_me */
export const shipmentsSharedWithMe = (db: Db) => db.rpc('fn_shipments_shared_with_me')

/** One shipment from public.v_shipments (all columns). */
export const shipmentView = (db: Db, id: string) => db.from('v_shipments').select('*').eq('id', id)

/** Transport and B/L details of one shipment (public.shipments). */
export const shipmentDetail = (db: Db, id: string) =>
  db
    .from('shipments')
    .select('port_of_loading, port_of_discharge, incoterm, description, tenant_id, flow_version, created_at')
    .eq('id', id)
    .single()

/** public.fn_shipment_booking: THE JOURNEY of one shipment, its route, booking and dates; nothing for a shipping request. */
export const shipmentJourney = (db: Db, id: string) => db.rpc('fn_shipment_booking', { p_shipment: id })

/** public.fn_shipment_next: STEP 5 of one shipment, at customs or at the warehouse; nothing for a shipping request. */
export const shipmentNext = (db: Db, id: string) => db.rpc('fn_shipment_next', { p_shipment: id })

/** public.fn_customs_options: the customs regimes a FIN or FOU can use; nothing without Customs. */
export const customsOptions = (db: Db, id: string) => db.rpc('fn_customs_options', { p_shipment: id })

/** public.fn_shipment_authorization: whether Customs authorized an import, and what is missing; nothing when it needs none. */
export const shipmentAuthorization = (db: Db, id: string) => db.rpc('fn_shipment_authorization', { p_shipment: id })

/** public.fn_hs_accepted: both HS codes of each line of the import declarations, with the duty of each. */
export const hsAccepted = (db: Db, id: string) => db.rpc('fn_hs_accepted', { p_shipment: id })

/** public.fn_declaration_news: where a declaration differs from its shipment, and what changed after it. */
export const declarationNews = (db: Db, id: string) => db.rpc('fn_declaration_news', { p_shipment: id })

/** public.fn_export_chances: which agreement fits an export, and which open customs goods it can settle. */
export const exportChances = (db: Db, id: string) => db.rpc('fn_export_chances', { p_shipment: id })

/** public.fn_shipment_statuses_of: the eight statuses of one shipment, side by side */
export const shipmentStatusesOf = (db: Db, id: string) => db.rpc('fn_shipment_statuses_of', { p_shipment: id })

/** public.fn_shipment_tabs: which tabs of the page of one shipment this person has. */
export const shipmentTabs = (db: Db, id: string) => db.rpc('fn_shipment_tabs', { p_shipment: id })

/** public.fn_shipment_tab: what one tab of the page of a shipment shows; nothing for somebody who may not see it. */
export const shipmentTab = (db: Db, id: string, tab: string) =>
  db.rpc('fn_shipment_tab', { p_shipment: id, p_tab: tab })

/** public.fn_open_steps: what waits for somebody, for the steps of one shipment on its page. */
export const openSteps = (db: Db) => db.rpc('fn_open_steps')

/** public.fn_shipment_order_details: the orders of a shipment or request with their goods, without prices. */
export const shipmentOrderDetails = (db: Db, id: string) => db.rpc('fn_shipment_order_details', { p_shipment: id })

/** public.fn_my_bookings: the bookings requested from my organization. */
export const myBookings = (db: Db) => db.rpc('fn_my_bookings')

/** public.fn_my_booking: one of them, by its shipment. */
export const myBooking = (db: Db, id: string) => db.rpc('fn_my_booking', { p_shipment: id })

/** public.fn_shipment_plan: THE MOVEMENT of one shipment, and what can be chosen; nothing for another kind of process. */
export const shipmentPlan = (db: Db, id: string) => db.rpc('fn_shipment_plan', { p_shipment: id })

/** public.fn_shipment_services: the services that fit one shipment and those chosen for it; nothing for another kind of process. */
export const shipmentServices = (db: Db, id: string) => db.rpc('fn_shipment_services', { p_shipment: id })

/** public.fn_shipment_tender: contract, tariff or spot quote for each service, the tenders, and who can be asked. */
export const shipmentTender = (db: Db, id: string) => db.rpc('fn_shipment_tender', { p_shipment: id })

/** public.fn_tender_comparison: the offers of a tender side by side, and what was decided. */
export const tenderComparison = (db: Db, id: string) => db.rpc('fn_tender_comparison', { p_tender: id })

/** public.fn_my_tenders: the spot quote requests sent to my organization. */
export const myTenders = (db: Db) => db.rpc('fn_my_tenders')

/** public.fn_my_tender: one of them, with what a price needs and my own answer. */
export const myTender = (db: Db, id: string) => db.rpc('fn_my_tender', { p_tender: id })

/** public.fn_shipment_courier: courier and tracking number of one shipment. */
export const shipmentCourier = (db: Db, id: string) => db.rpc('fn_shipment_courier', { p_shipment: id })

/** public.fn_shipment_port_days: free days and storage at the port of arrival; nothing for other than an import. */
/** public.fn_shipment_dates: the events that lead to the status of a shipment; null for a request */
export const shipmentDates = (db: Db, id: string) => db.rpc('fn_shipment_dates', { p_shipment: id })
export const shipmentPortDays = (db: Db, id: string) => db.rpc('fn_shipment_port_days', { p_shipment: id })

/** public.fn_shipment_papers: what the invoice, packing list, transport document, certificates and declarations of one shipment say. */
export const shipmentPapers = (db: Db, id: string) => db.rpc('fn_shipment_papers', { p_shipment: id })

/** public.fn_shipment_file: what keeps the file of a shipment open, and who closed it; for managers only. */
export const shipmentFile = (db: Db, id: string) => db.rpc('fn_shipment_file', { p_shipment: id })

/** public.fn_contracts: the contracts and published tariffs a shipment can travel under. */
export const contractChoices = (db: Db) => db.rpc('fn_contracts')

/** Steps of one shipment with their template step and phase, by step id; not those that were taken out of the process. */
export const shipmentSteps = (db: Db, id: string) =>
  db
    .from('shipment_steps')
    .select(
      'id, status, notes, step_id, steps!inner(id, name, position, is_external, sla_hours, tool_type, phase_id, phases(id, name, position))',
    )
    .eq('shipment_id', id)
    .eq('steps.is_active', true)
    .order('step_id')
    .overrideTypes<{ steps: StepDef | null }[]>()

/** Super Admin tools (public.system_tools), all or one by code. */
export const systemTools = (db: Db) => db.from('system_tools').select('*').order('sort').order('name')
export const systemTool = (db: Db, code: string) => db.from('system_tools').select('*').eq('code', code).maybeSingle()

/** The saved run of one tool on one shipment (public.tool_runs). */
export const toolRun = (db: Db, toolId: string, shipmentId: string) =>
  db.from('tool_runs').select('*').eq('tool_id', toolId).eq('shipment_id', shipmentId).maybeSingle()

/** Quotations of one shipment (public.quotations), newest first or cheapest first. */
export const shipmentQuotations = (db: Db, shipmentId: string, by: 'submitted_at' | 'total_rate') =>
  db
    .from('quotations')
    .select('*')
    .eq('shipment_id', shipmentId)
    .order(by, { ascending: by === 'total_rate' })
    .overrideTypes<{ rate_lines: RateLine[] | null }[]>()

/** The B/L check of one shipment, if any (public.bl_checks). */
export const blCheckOf = (db: Db, shipmentId: string) =>
  db
    .from('bl_checks')
    .select('*')
    .eq('shipment_id', shipmentId)
    .order('checked_at', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle()

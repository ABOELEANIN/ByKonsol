// Database functions the shipment tools AI API routes call (server side, any Supabase client).
// Routes call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { createAdminClient } from '@/infra/supabase/admin'
import type { AnyDb } from '@/infra/supabase/types'

type Admin = ReturnType<typeof createAdminClient>

/** public.fn_flow_ai_key */
export const flowAiKey = (db: AnyDb) => db.rpc('fn_flow_ai_key')

/** public.fn_flow_ai_status */
export const flowAiStatus = (db: AnyDb) => db.rpc('fn_flow_ai_status')

/** public.is_super_admin */
export const isSuperAdmin = (db: AnyDb) => db.rpc('is_super_admin')

/** public.fn_tender_mails: whom the e-mail of a spot quote request goes to (service role only). */
export const tenderMails = (db: Admin, tender: string) => db.rpc('fn_tender_mails', { p_tender: tender })

/** public.fn_tender_mailed: these service providers got it (service role only). */
export const tenderMailed = (db: Admin, tender: string, providers: string[]) =>
  db.rpc('fn_tender_mailed', { p_tender: tender, p_providers: providers })

/** public.fn_comparison_mails: whom the e-mail of a comparison that waits for approval goes to (service role only). */
export const comparisonMails = (db: Admin, tender: string) => db.rpc('fn_comparison_mails', { p_tender: tender })

/** public.fn_comparison_mailed: that e-mail went out (service role only). */
export const comparisonMailed = (db: Admin, comparison: string) =>
  db.rpc('fn_comparison_mailed', { p_comparison: comparison })

/** public.fn_load_mails: whom the e-mail goes to when a shipment waits for one service provider (service role only). */
export const loadMails = (db: Admin, load: string) => db.rpc('fn_load_mails', { p_load: load })

/** public.fn_load_mailed: that e-mail went out (service role only). */
export const loadMailed = (db: Admin, load: string) => db.rpc('fn_load_mailed', { p_load: load })

/** public.fn_booking_mails: whom the e-mail of a booking request goes to (service role only). */
export const bookingMails = (db: Admin, shipment: string) => db.rpc('fn_booking_mails', { p_shipment: shipment })

/** public.fn_booking_mailed: that e-mail went out (service role only). */
export const bookingMailed = (db: Admin, shipment: string) => db.rpc('fn_booking_mailed', { p_shipment: shipment })

// Tables and storage buckets the shipment tools API routes read and write. A route starts its query
// from one of these instead of .from() / .storage (docs/adr/0006-data-access.md).
const systemToolsTable = (db: AnyDb) => db.from('system_tools')
const vShipmentsTable = (db: AnyDb) => db.from('v_shipments')

// Reads and changes that one route or screen needs, each under its own name.
export const toolById = (db: AnyDb, id: string) => systemToolsTable(db).select('*').eq('id', id).maybeSingle()

export const shipmentForTool = (db: AnyDb, id: string) => vShipmentsTable(db).select('*').eq('id', id).maybeSingle()

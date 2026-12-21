// Database functions the shipment tools AI API routes call (server side, any Supabase client).
// Routes call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { AnyDb } from '@/infra/supabase/types'

/** public.fn_flow_ai_key */
export const flowAiKey = (db: AnyDb) => db.rpc('fn_flow_ai_key')

/** public.fn_flow_ai_status */
export const flowAiStatus = (db: AnyDb) => db.rpc('fn_flow_ai_status')

/** public.is_super_admin */
export const isSuperAdmin = (db: AnyDb) => db.rpc('is_super_admin')

// Tables and storage buckets the shipment tools API routes read and write. A route starts its query
// from one of these instead of .from() / .storage (docs/adr/0006-data-access.md).
export const systemToolsTable = (db: AnyDb) => db.from('system_tools')
export const vShipmentsTable = (db: AnyDb) => db.from('v_shipments')

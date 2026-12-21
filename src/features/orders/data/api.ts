// Database functions the AI order import API routes call (server side, any Supabase client).
// Routes call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { AnyDb, RpcArgs } from '@/infra/supabase/types'

/** public.fn_can_bulk_orders */
export const canBulkOrders = (db: AnyDb, args: RpcArgs<'fn_can_bulk_orders'>) => db.rpc('fn_can_bulk_orders', args)

/** public.fn_flow_ai_key */
export const flowAiKey = (db: AnyDb) => db.rpc('fn_flow_ai_key')

/** public.fn_flow_ai_status */
export const flowAiStatus = (db: AnyDb) => db.rpc('fn_flow_ai_status')

/** public.fn_master_incoterms */
export const masterIncoterms = (db: AnyDb) => db.rpc('fn_master_incoterms')

/** public.fn_master_uoms */
export const masterUoms = (db: AnyDb) => db.rpc('fn_master_uoms')

/** public.fn_my_partner_companies_j */
export const myPartnerCompaniesJ = (db: AnyDb, args: RpcArgs<'fn_my_partner_companies_j'>) =>
  db.rpc('fn_my_partner_companies_j', args)

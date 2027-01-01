// Database calls for purchase and sales orders. Components and hooks call these instead of .rpc() / .from()
// (docs/ARCHITECTURE.md, "Data access"). Each function returns the Supabase query unchanged, so callers keep
// the same { data, error } answer and types.
import type { Db, RpcArgs } from '@/infra/supabase/types'
import type { OrderKind } from '../lib/ordersExcel'

const HEAD = { PO: 'purchase_orders', SO: 'sales_orders' } as const
const LINES = { PO: 'purchase_order_lines', SO: 'sales_order_lines' } as const

const withLines = (db: Db, kind: OrderKind) =>
  db
    .from(HEAD[kind])
    .select(
      `id,tenant_id,stakeholder_id,order_no,order_date,incoterm,currency,status,notes,created_at,entry_source,extra,party_organization_id,approved_on,approved_by,approval_ref,ready_on,billing_party_id,lines:${LINES[kind]}(line_no,item_code,description_ar,description_en,uom,qty,hs_code,unit_price,total_price,line_key,extra)`,
    )

/** One order with its lines as it is now, or null. */
export const getOrder = (db: Db, kind: OrderKind, id: string) => withLines(db, kind).eq('id', id).maybeSingle()

/** The data API gives 1,000 rows at most. */
const PAGE = 1000

/** public.purchase_orders / public.sales_orders with their lines, newest first: the 1,000 behind the first `after`. */
function orderPage(db: Db, kind: OrderKind, company: string, after: number) {
  let q = withLines(db, kind).order('order_date', { ascending: false }).order('order_no').order('id')
  if (company) q = q.eq('tenant_id', company)
  return q.range(after, after + PAGE - 1)
}

/** All orders with their lines, newest first. A page that cannot be read gives the error, never a part of the list. */
export async function listOrders(db: Db, kind: OrderKind, company: string) {
  const all = []
  for (;;) {
    const { data, error } = await orderPage(db, kind, company, all.length)
    if (error) return { data: null, error }
    all.push(...data)
    if (data.length < PAGE) return { data: all, error: null }
  }
}

/** public.fn_partner_list_v2: the company's Master Data partners. */
export const listPartners = (db: Db, company: string) => db.rpc('fn_partner_list_v2', { p_company: company })

/** public.fn_save_orders: adds or updates orders with their lines. */
export const saveOrders = (db: Db, args: RpcArgs<'fn_save_orders'>) => db.rpc('fn_save_orders', args)

/** public.fn_set_order_cancelled: cancels or reopens one order. */
export const setOrderCancelled = (db: Db, args: RpcArgs<'fn_set_order_cancelled'>) =>
  db.rpc('fn_set_order_cancelled', args)

/** public.fn_decide_stakeholder: the Logistics Manager approves or rejects a new partner. */
export const decideStakeholder = (db: Db, args: RpcArgs<'fn_decide_stakeholder'>) =>
  db.rpc('fn_decide_stakeholder', args)

/** public.fn_verify_stakeholder: replaces a temporary partner tax ID with the real one. */
export const verifyStakeholder = (db: Db, args: RpcArgs<'fn_verify_stakeholder'>) =>
  db.rpc('fn_verify_stakeholder', args)

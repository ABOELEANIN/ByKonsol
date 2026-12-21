// Reads for the director's MY COMPANIES lists. Components call these instead of .from()
// (docs/adr/0006-data-access.md). Each returns the query unchanged, so a caller may add a search filter.
import type { Db } from '@/infra/supabase/types'

/** Purchase or sales orders of the given companies, with a total count. */
export const companiesOrders = (db: Db, kind: 'purchase_orders' | 'sales_orders', companyIds: string[]) =>
  db
    .from(kind)
    .select('id, tenant_id, order_no, order_date, incoterm, currency, status', { count: 'exact' })
    .in('tenant_id', companyIds)

/** Shipments of the given companies, with a total count. */
export const companiesShipments = (db: Db, companyIds: string[]) =>
  db
    .from('shipments')
    .select(
      'id, tenant_id, reference, description, status, started_at, due_at, completed_at, port_of_loading, port_of_discharge, incoterm',
      { count: 'exact' },
    )
    .in('tenant_id', companyIds)

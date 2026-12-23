// Reads for the partner screens. Components call these instead of .from() (docs/adr/0006-data-access.md).
// Each returns the query unchanged.
import type { Db } from '@/infra/supabase/types'

/** Partner role types (vendor, customer, LSP...), in menu order. */
export const listRoleTypes = (db: Db) => db.from('role_types').select('code,name,portal_only').order('sort')

/** Every portal company id (Super Admin company filter). */
export const tenantIds = (db: Db) => db.from('tenants').select('id')

/** Open partner review items (old partner codes to check), by name. */
export const openReviewItems = (db: Db) =>
  db
    .from('partner_review_queue')
    .select('id,legacy_prt_code,name,country_code,reason')
    .eq('status', 'open')
    .order('name')
    .limit(500)

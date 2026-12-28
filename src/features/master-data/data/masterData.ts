// Database functions for master data tables (read, save, import, delete rows).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_my_partner_companies_j */
export const myPartnerCompaniesJ = (db: Db, args: RpcArgs<'fn_my_partner_companies_j'>) =>
  db.rpc('fn_my_partner_companies_j', args)

/** public.mdx_access_defaults */
export const mdxAccessDefaults = (db: Db) => db.rpc('mdx_access_defaults')

/** public.mdx_counts */
export const mdxCounts = (db: Db) => db.rpc('mdx_counts')

/** public.mdx_import */
export const mdxImport = (db: Db, args: RpcArgs<'mdx_import'>) => db.rpc('mdx_import', args)

/** public.mdx_my_levels */
export const mdxMyLevels = (db: Db) => db.rpc('mdx_my_levels')

/** public.mdx_page: the first rows, by their key */
export const mdxPage = (db: Db, args: RpcArgs<'mdx_page'>) => db.rpc('mdx_page', args)
/** public.mdx_page_by: one page of a list in the order of a column */
export const mdxPageBy = (db: Db, args: RpcArgs<'mdx_page_by'>) => db.rpc('mdx_page_by', args)

/** public.mdx_upsert_row */
export const mdxUpsertRow = (db: Db, args: RpcArgs<'mdx_upsert_row'>) => db.rpc('mdx_upsert_row', args)

/** public.fn_locations_import: locations & sites from a file; the answer has one line for each */
export const locationsImport = (db: Db, args: RpcArgs<'fn_locations_import'>) => db.rpc('fn_locations_import', args)

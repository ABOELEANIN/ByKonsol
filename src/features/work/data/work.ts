// Database functions for My Portal: queue, step form, lookups, notifications.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_queue */
export const queue = (db: Db, args: RpcArgs<'fn_queue'>) => db.rpc('fn_queue', args)

/** public.fn_records */
export const stepRecords = (db: Db, args: RpcArgs<'fn_records'>) => db.rpc('fn_records', args)

/** public.fn_set_my_step_status */
export const setMyStepStatus = (db: Db, args: RpcArgs<'fn_set_my_step_status'>) => db.rpc('fn_set_my_step_status', args)

/** public.fn_shipment_step_detail */
export const shipmentStepDetail = (db: Db, args: RpcArgs<'fn_shipment_step_detail'>) =>
  db.rpc('fn_shipment_step_detail', args)

/** public.fn_step_flow */
export const stepFlow = (db: Db, args: RpcArgs<'fn_step_flow'>) => db.rpc('fn_step_flow', args)

/** public.fn_step_form */
export const stepForm = (db: Db, args: RpcArgs<'fn_step_form'>) => db.rpc('fn_step_form', args)

/** public.fn_submit_record */
export const submitRecord = (db: Db, args: RpcArgs<'fn_submit_record'>) => db.rpc('fn_submit_record', args)

/** public.fn_cache_mdx: every row of a short Master Data list, as [key, columns] */
export const wholeList = (db: Db, code: string) => db.rpc('fn_cache_mdx', { p_code: code })

/** public.mdx_lookup */
export const mdxLookup = (db: Db, args: RpcArgs<'mdx_lookup'>) => db.rpc('mdx_lookup', args)

/** public.fn_app_table_rows: the same for a table that is not a Master Data list */
export const appTableRows = (db: Db, args: RpcArgs<'fn_app_table_rows'>) => db.rpc('fn_app_table_rows', args)

/** public.fn_column_lookup: the values an organization's own column can take, only of that organization */
export const columnRows = (db: Db, args: RpcArgs<'fn_column_lookup'>) => db.rpc('fn_column_lookup', args)

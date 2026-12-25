// The details of any organization in core.organizations, for the portal admins. Components call these instead of .rpc()
// (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_org_admin_find: every organization by name or number, the general directory included */
export const orgAdminFind = (db: Db, args: RpcArgs<'fn_org_admin_find'>) => db.rpc('fn_org_admin_find', args)

/** public.fn_org_admin_get */
export const orgAdminGet = (db: Db, args: RpcArgs<'fn_org_admin_get'>) => db.rpc('fn_org_admin_get', args)

/** public.fn_org_admin_lists: countries and site types, named in the given language */
export const orgAdminLists = (db: Db, args: RpcArgs<'fn_org_admin_lists'>) => db.rpc('fn_org_admin_lists', args)

/** public.fn_org_admin_save: one part, a row without id is new */
export const orgAdminSave = (db: Db, args: RpcArgs<'fn_org_admin_save'>) => db.rpc('fn_org_admin_save', args)

/** public.fn_org_admin_delete */
export const orgAdminDelete = (db: Db, args: RpcArgs<'fn_org_admin_delete'>) => db.rpc('fn_org_admin_delete', args)

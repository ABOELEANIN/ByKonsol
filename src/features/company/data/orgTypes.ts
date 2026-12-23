// Database functions for organization types (core.org_type). Components call these instead of .rpc()
// (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_org_types: the list of types, named in the given language */
export const listOrgTypes = (db: Db, args: RpcArgs<'fn_org_types'>) => db.rpc('fn_org_types', args)

/** public.fn_org_type_of: the type of the given organizations */
export const orgTypeOf = (db: Db, args: RpcArgs<'fn_org_type_of'>) => db.rpc('fn_org_type_of', args)

/** public.fn_org_type_set */
export const orgTypeSet = (db: Db, args: RpcArgs<'fn_org_type_set'>) => db.rpc('fn_org_type_set', args)

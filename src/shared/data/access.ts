// Permission checks any page may make. Only data/ folders call .rpc() (docs/adr/0006-data-access.md).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_has_perm: does the signed-in user have this permission code? */
export const hasPerm = (db: Db, perm: RpcArgs<'fn_has_perm'>['p_perm']) => db.rpc('fn_has_perm', { p_perm: perm })

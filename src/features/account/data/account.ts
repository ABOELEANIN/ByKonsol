// Database functions for MY PROFILE (own details, password change).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_change_my_password */
export const changeMyPassword = (db: Db, args: RpcArgs<'fn_change_my_password'>) =>
  db.rpc('fn_change_my_password', args)

/** public.fn_my_profile */
export const myProfile = (db: Db) => db.rpc('fn_my_profile')

/** public.fn_my_profile_save */
export const myProfileSave = (db: Db, args: RpcArgs<'fn_my_profile_save'>) => db.rpc('fn_my_profile_save', args)

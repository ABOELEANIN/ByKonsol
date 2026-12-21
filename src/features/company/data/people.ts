// Database functions for people of a company: departments, job functions, manager, role, removal, invites.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_director_make */
export const directorMake = (db: Db, args: RpcArgs<'fn_director_make'>) => db.rpc('fn_director_make', args)

/** public.fn_invite_cancel */
export const inviteCancel = (db: Db, args: RpcArgs<'fn_invite_cancel'>) => db.rpc('fn_invite_cancel', args)

/** public.fn_set_logistics_manager */
export const setLogisticsManager = (db: Db, args: RpcArgs<'fn_set_logistics_manager'>) =>
  db.rpc('fn_set_logistics_manager', args)

/** public.fn_set_user_manager */
export const setUserManager = (db: Db, args: RpcArgs<'fn_set_user_manager'>) => db.rpc('fn_set_user_manager', args)

/** public.fn_user_department_add */
export const userDepartmentAdd = (db: Db, args: RpcArgs<'fn_user_department_add'>) =>
  db.rpc('fn_user_department_add', args)

/** public.fn_user_department_remove */
export const userDepartmentRemove = (db: Db, args: RpcArgs<'fn_user_department_remove'>) =>
  db.rpc('fn_user_department_remove', args)

/** public.fn_user_remove */
export const userRemove = (db: Db, args: RpcArgs<'fn_user_remove'>) => db.rpc('fn_user_remove', args)

/** public.fn_user_set_functions */
export const userSetFunctions = (db: Db, args: RpcArgs<'fn_user_set_functions'>) =>
  db.rpc('fn_user_set_functions', args)

/** public.fn_user_update */
export const userUpdate = (db: Db, args: RpcArgs<'fn_user_update'>) => db.rpc('fn_user_update', args)

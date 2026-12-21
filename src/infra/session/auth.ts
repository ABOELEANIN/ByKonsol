// Session reads made while signing in, at the auth callback and on the security pages. Part of src/infra, so it
// may call the database directly (docs/adr/0006-data-access.md).
import type { AnyDb, RpcArgs } from '@/infra/supabase/types'

/** A user's profile row (public.users). */
export const profileById = (db: AnyDb, id: string) => db.from('users').select('*').eq('id', id).maybeSingle()

/** A user's full name (public.users). */
export const fullNameById = (db: AnyDb, id: string) => db.from('users').select('full_name').eq('id', id).maybeSingle()

/** public.fn_auth_login_for_email: the ByKonsol login that uses this email (company SSO hand-over). */
export const authLoginForEmail = (db: AnyDb, args: RpcArgs<'fn_auth_login_for_email'>) =>
  db.rpc('fn_auth_login_for_email', args)

/** public.fn_nav_start_page: the page to open after sign-in. */
export const navStartPage = (db: AnyDb) => db.rpc('fn_nav_start_page')

/** public.me_role: the signed-in user's role (the acting role while acting as someone). */
export const myRole = (db: AnyDb) => db.rpc('me_role')

/** public.fn_password_changed: clears "must change password" after a new password is set. */
export const passwordChanged = (db: AnyDb) => db.rpc('fn_password_changed')

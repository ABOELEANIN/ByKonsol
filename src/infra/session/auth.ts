// Session reads made while signing in, at the auth callback and on the security pages. Part of src/infra, so it
// may call the database directly (docs/adr/0006-data-access.md).
import type { AnyDb, RpcArgs } from '@/infra/supabase/types'
import { isDemoAccount } from './demo'

/** A user's profile row (public.users). */
export const profileById = (db: AnyDb, id: string) => db.from('users').select('*').eq('id', id).maybeSingle()

/** A user's full name (public.users). */
export const fullNameById = (db: AnyDb, id: string) => db.from('users').select('full_name').eq('id', id).maybeSingle()

/** public.fn_auth_login_for_email: the ByKONSOL login that uses this email (company SSO hand-over). */
export const authLoginForEmail = (db: AnyDb, args: RpcArgs<'fn_auth_login_for_email'>) =>
  db.rpc('fn_auth_login_for_email', args)

/** public.fn_nav_start_page: the page to open after sign-in. */
const navStartPage = (db: AnyDb) => db.rpc('fn_nav_start_page')

/** My MAP over the whole window, one of the pages that can be chosen as the start page. */
export const MAP_FULL = '/my-map/full'

/** The page the Portal Super Admin chose to open after sign-in, or `usual` when none is chosen. */
export async function startPageOr(db: AnyDb, usual: string): Promise<string> {
  try {
    const { data } = await navStartPage(db)
    if (typeof data === 'string' && /^\/[A-Za-z0-9]/.test(data)) return data
  } catch {
    /* the usual page */
  }
  return usual
}

/** Ends every ACT AS of this person, so that a new sign-in starts as themselves. The people of a demo account share it, so
 *  there only STOP ends it. A sign-in never fails by it: STOP is on every page. */
export async function endActing(db: AnyDb, who: Parameters<typeof isDemoAccount>[0]) {
  if (isDemoAccount(who)) return
  try {
    await Promise.all([
      db.rpc('fn_act_as_admin_stop'),
      db.rpc('fn_act_as_manager_stop'),
      db.rpc('fn_act_as_internal_stop'),
      db.rpc('fn_act_as_stop'),
    ])
  } catch {
    /* STOP ends it */
  }
}

/** public.me_role: the signed-in user's role (the acting role while acting as someone). */
export const myRole = (db: AnyDb) => db.rpc('me_role')

/** public.fn_password_changed: clears "must change password" after a new password is set. */
export const passwordChanged = (db: AnyDb) => db.rpc('fn_password_changed')

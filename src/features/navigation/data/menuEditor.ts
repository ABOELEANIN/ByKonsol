// Database functions for the Super Admin MENU LAYOUT editor (side menu groups, start pages).
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_nav_menu_get */
export const navMenuGet = (db: Db) => db.rpc('fn_nav_menu_get')

/** public.fn_nav_menu_reset */
export const navMenuReset = (db: Db) => db.rpc('fn_nav_menu_reset')

/** public.fn_nav_menu_save */
export const navMenuSave = (db: Db, args: RpcArgs<'fn_nav_menu_save'>) => db.rpc('fn_nav_menu_save', args)

/** public.fn_nav_start_get */
export const navStartGet = (db: Db) => db.rpc('fn_nav_start_get')

/** public.fn_nav_start_save */
export const navStartSave = (db: Db, args: RpcArgs<'fn_nav_start_save'>) => db.rpc('fn_nav_start_save', args)

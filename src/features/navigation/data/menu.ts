// Database calls of the side menu. Components call these instead of .rpc() / .from() (docs/ARCHITECTURE.md).
import type { Db } from '@/infra/supabase/types'

/** public.fn_nav_menu_get: the side menu layout the Portal Super Admin saved (empty = built-in menu). */
export const getNavMenu = (db: Db) => db.rpc('fn_nav_menu_get')

// Saved table layouts per user (public.ui_table_layouts) and the defaults for everyone
// (public.ui_table_layout_defaults), used by TableKit. Only data/ folders call .from()/.rpc()
// (docs/adr/0006-data-access.md); shared parts keep theirs here.
import type { Json } from '@/infra/supabase/database.types'
import type { Db, RpcArgs } from '@/infra/supabase/types'
import type { View } from '@/shared/lib/listRows'

export const myLayouts = (db: Db) => db.from('ui_table_layouts').select('table_key,pref')
export const layoutDefaults = (db: Db) => db.from('ui_table_layout_defaults').select('table_key,pref')

/** Saves one or more of the signed-in user's layouts. */
export const saveLayouts = (db: Db, rows: { user_id: string; table_key: string; pref: Json; updated_at: string }[]) =>
  db.from('ui_table_layouts').upsert(rows)

/** Removes the signed-in user's layout for one table. */
export const deleteLayout = (db: Db, tableKey: string) => db.from('ui_table_layouts').delete().eq('table_key', tableKey)

/** public.fn_layout_set_default */
export const layoutSetDefault = (db: Db, args: RpcArgs<'fn_layout_set_default'>) =>
  db.rpc('fn_layout_set_default', args)

/** public.fn_layouts_reset_all */
export const layoutsResetAll = (db: Db) => db.rpc('fn_layouts_reset_all')

/** The views of one list that the signed-in user saved; kept beside the layouts of the tables. */
export const myViews = (db: Db, list: string) =>
  db.from('ui_table_layouts').select('pref').eq('table_key', `view:${list}`).maybeSingle()
export const saveViews = (db: Db, userId: string, list: string, views: View[]) =>
  db.from('ui_table_layouts').upsert({
    ...{ user_id: userId, table_key: `view:${list}`, pref: { views } },
    updated_at: new Date().toISOString(),
  })

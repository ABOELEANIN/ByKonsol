// Uploaded icon pictures (public.app_icons). Only the Portal Super Admin may change them (row rules).
import type { Db } from '@/infra/supabase/types'

export const ownIcons = (db: Db) => db.from('app_icons').select('name,note,updated_at').order('name')

export const saveOwnIcon = (
  db: Db,
  icon: { name: string; dark: string; light: string | null; note: string | null; updated_at: string },
) => db.from('app_icons').upsert(icon)

export const removeOwnIcon = (db: Db, name: string) => db.from('app_icons').delete().eq('name', name).select('name')

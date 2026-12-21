// Public website and sign-in page content (public.site_content). Only data/ folders call .from()
// (docs/adr/0006-data-access.md).
import type { AnyDb } from '@/infra/supabase/types'

/** Content of several site pages by key. */
export const siteContents = (db: AnyDb, keys: string[]) =>
  db.from('site_content').select('key, content').in('key', keys)

/** Content of one site page by key. */
export const siteContentOf = (db: AnyDb, key: string) =>
  db.from('site_content').select('content').eq('key', key).maybeSingle()

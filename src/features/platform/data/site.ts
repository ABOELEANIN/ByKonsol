// Public website content (public.site_content), website assistant log (public.site_assistant_log) and the
// legal inbox bucket. Components call these instead of .from() / .storage (docs/adr/0006-data-access.md).
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'

/** A page's saved content ('landing', 'login', 'assistant'). */
export const siteContent = (db: Db, key: string) =>
  db.from('site_content').select('content, updated_at').eq('key', key).maybeSingle()
/** Only when a page was last published. */
export const siteContentUpdatedAt = (db: Db, key: string) =>
  db.from('site_content').select('updated_at').eq('key', key).maybeSingle()
export const assistantSettings = (db: Db) =>
  db.from('site_content').select('content').eq('key', 'assistant').maybeSingle()
export const saveAssistantSettings = (db: Db, content: Json) =>
  db.from('site_content').upsert({ key: 'assistant', content })

/** The newest 200 questions asked to the website assistant. */
export const assistantLog = (db: Db) =>
  db
    .from('site_assistant_log')
    .select('id,created_at,question,reply,verdict,reason,alert_status,alert_error,reviewed,visitor_hash')
    .order('created_at', { ascending: false })
    .limit(200)
export const markAssistantReviewed = (db: Db, id: string) =>
  db.from('site_assistant_log').update({ reviewed: true }).eq('id', id).select('id')

/** A document sent to the legal registry inbox. */
export const uploadLegalFile = (db: Db, path: string, file: File) => db.storage.from('legal-inbox').upload(path, file)

/** The landing page content with who last published it. */
export const landingWithAuthor = (db: Db) =>
  db.from('site_content').select('content, updated_at, updated_by').eq('key', 'landing').maybeSingle()

/** A user's full name (public.users). */
export const userFullName = (db: Db, id: string) => db.from('users').select('full_name').eq('id', id).maybeSingle()

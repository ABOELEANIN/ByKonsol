// Database functions the website assistant and site icon API routes call (server side, any Supabase client).
// Routes call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { AnyDb, RpcArgs } from '@/infra/supabase/types'
import type { Meter } from '@/infra/http/aiService'
import type { TablesInsert } from '@/infra/supabase/database.types'

/** public.fn_assistant_alert_mailbox */
export const assistantAlertMailbox = (db: AnyDb) => db.rpc('fn_assistant_alert_mailbox')

/**
 * public.fn_ai_start and fn_ai_done: writes down what each question to an AI costs this organization (null: ByKONSOL itself).
 * start throws when the organization reached its limit of the month; then the AI is not asked.
 */
export const aiMeter = (admin: AnyDb, tenant: string | null, feature: string): Meter => ({
  async start(model, atMost) {
    const args = { p_tenant: tenant, p_feature: feature, p_model: model, p_usd: atMost }
    const { data, error } = await admin.rpc('fn_ai_start', args)
    if (error || !data?.id) throw new Error(data?.error || error?.message || 'The AI cost could not be written down')
    return data.id
  },
  async done(id, usage, usd) {
    await admin.rpc('fn_ai_done', { p_id: id, p_in: usage.input, p_out: usage.output, p_usd: usd })
  },
})

/** public.fn_email_smtp_creds */
export const emailSmtpCreds = (db: AnyDb, args: RpcArgs<'fn_email_smtp_creds'>) => db.rpc('fn_email_smtp_creds', args)

// Tables and storage buckets the website assistant API routes read and write. A route starts its query
// from one of these instead of .from() / .storage (docs/adr/0006-data-access.md).
const siteAssistantLogTable = (db: AnyDb) => db.from('site_assistant_log')
const siteContentTable = (db: AnyDb) => db.from('site_content')

// Reads and changes that one route or screen needs, each under its own name.
/** Questions that still need a warning e-mail, oldest first */
export const suspiciousQuestions = (db: AnyDb) =>
  siteAssistantLogTable(db)
    .select('id,created_at,question,reason,page,user_agent,visitor_hash')
    .eq('verdict', 'suspicious')
    .eq('alert_status', 'pending')
    .order('created_at')
    .limit(20)

export const markWarned = (db: AnyDb, ids: string[]) =>
  siteAssistantLogTable(db)
    .update({ alert_status: 'sent', alerted_at: new Date().toISOString(), alert_error: null })
    .in('id', ids)

export const markWarningFailed = (db: AnyDb, ids: string[], error: string) =>
  siteAssistantLogTable(db).update({ alert_error: error }).in('id', ids)

/** A text block of the public site */
export const siteContent = (db: AnyDb, key: string) =>
  siteContentTable(db).select('content').eq('key', key).maybeSingle()

export const logQuestion = (db: AnyDb, row: TablesInsert<'site_assistant_log'>) => siteAssistantLogTable(db).insert(row)

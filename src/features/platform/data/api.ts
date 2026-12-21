// Database functions the website assistant and site icon API routes call (server side, any Supabase client).
// Routes call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { AnyDb, RpcArgs } from '@/infra/supabase/types'

/** public.fn_assistant_alert_mailbox */
export const assistantAlertMailbox = (db: AnyDb) => db.rpc('fn_assistant_alert_mailbox')

/** public.fn_email_smtp_creds */
export const emailSmtpCreds = (db: AnyDb, args: RpcArgs<'fn_email_smtp_creds'>) => db.rpc('fn_email_smtp_creds', args)

// Tables and storage buckets the website assistant API routes read and write. A route starts its query
// from one of these instead of .from() / .storage (docs/adr/0006-data-access.md).
export const siteAssistantLogTable = (db: AnyDb) => db.from('site_assistant_log')
export const siteContentTable = (db: AnyDb) => db.from('site_content')

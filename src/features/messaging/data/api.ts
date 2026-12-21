// Database functions the e-mail, learning and WhatsApp API routes call (server side, any Supabase client).
// Routes call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { AnyDb, RpcArgs } from '@/infra/supabase/types'

/** public.fn_agent_email_jobs */
export const agentEmailJobs = (db: AnyDb, args: RpcArgs<'fn_agent_email_jobs'>) => db.rpc('fn_agent_email_jobs', args)

/** public.fn_agent_email_sent */
export const agentEmailSent = (db: AnyDb, args: RpcArgs<'fn_agent_email_sent'>) => db.rpc('fn_agent_email_sent', args)

/** public.fn_agent_reply_jobs */
export const agentReplyJobs = (db: AnyDb, args: RpcArgs<'fn_agent_reply_jobs'>) => db.rpc('fn_agent_reply_jobs', args)

/** public.fn_agent_reply_result */
export const agentReplyResult = (db: AnyDb, args: RpcArgs<'fn_agent_reply_result'>) =>
  db.rpc('fn_agent_reply_result', args)

/** public.fn_email_my_mailboxes */
export const emailMyMailboxes = (db: AnyDb) => db.rpc('fn_email_my_mailboxes')

/** public.fn_email_record_sent */
export const emailRecordSent = (db: AnyDb, args: RpcArgs<'fn_email_record_sent'>) =>
  db.rpc('fn_email_record_sent', args)

/** public.fn_email_save_google */
export const emailSaveGoogle = (db: AnyDb, args: RpcArgs<'fn_email_save_google'>) =>
  db.rpc('fn_email_save_google', args)

/** public.fn_email_save_microsoft */
export const emailSaveMicrosoft = (db: AnyDb, args: RpcArgs<'fn_email_save_microsoft'>) =>
  db.rpc('fn_email_save_microsoft', args)

/** public.fn_email_secret_ok */
export const emailSecretOk = (db: AnyDb, args: RpcArgs<'fn_email_secret_ok'>) => db.rpc('fn_email_secret_ok', args)

/** public.fn_email_set_attachments */
export const emailSetAttachments = (db: AnyDb, args: RpcArgs<'fn_email_set_attachments'>) =>
  db.rpc('fn_email_set_attachments', args)

/** public.fn_email_smtp_creds */
export const emailSmtpCreds = (db: AnyDb, args: RpcArgs<'fn_email_smtp_creds'>) => db.rpc('fn_email_smtp_creds', args)

/** public.fn_email_sync_jobs */
export const emailSyncJobs = (db: AnyDb, args: RpcArgs<'fn_email_sync_jobs'>) => db.rpc('fn_email_sync_jobs', args)

/** public.fn_email_sync_save */
export const emailSyncSave = (db: AnyDb, args: RpcArgs<'fn_email_sync_save'>) => db.rpc('fn_email_sync_save', args)

/** public.fn_learn_email_done */
export const learnEmailDone = (db: AnyDb, args: RpcArgs<'fn_learn_email_done'>) => db.rpc('fn_learn_email_done', args)

/** public.fn_learn_email_jobs */
export const learnEmailJobs = (db: AnyDb, args: RpcArgs<'fn_learn_email_jobs'>) => db.rpc('fn_learn_email_jobs', args)

/** public.fn_wa_confirm_link */
export const waConfirmLink = (db: AnyDb, args: RpcArgs<'fn_wa_confirm_link'>) => db.rpc('fn_wa_confirm_link', args)

/** public.fn_wa_match_shipment */
export const waMatchShipment = (db: AnyDb, args: RpcArgs<'fn_wa_match_shipment'>) =>
  db.rpc('fn_wa_match_shipment', args)

/** public.fn_wa_open_shipments */
export const waOpenShipments = (db: AnyDb, args: RpcArgs<'fn_wa_open_shipments'>) =>
  db.rpc('fn_wa_open_shipments', args)

/** public.fn_wa_step_action */
export const waStepAction = (db: AnyDb, args: RpcArgs<'fn_wa_step_action'>) => db.rpc('fn_wa_step_action', args)

/** public.fn_wa_user_by_phone */
export const waUserByPhone = (db: AnyDb, args: RpcArgs<'fn_wa_user_by_phone'>) => db.rpc('fn_wa_user_by_phone', args)

// Tables and storage buckets the e-mail, learning and WhatsApp API routes read and write. A route starts its query
// from one of these instead of .from() / .storage (docs/adr/0006-data-access.md).
export const agentEmailThreadsTable = (db: AnyDb) => db.from('agent_email_threads')
export const emailFoldersTable = (db: AnyDb) => db.from('email_folders')
export const emailMessagesTable = (db: AnyDb) => db.from('email_messages')
export const emailThreadsTable = (db: AnyDb) => db.from('email_threads')
export const shipmentStepsTable = (db: AnyDb) => db.from('shipment_steps')
export const shipmentsTable = (db: AnyDb) => db.from('shipments')
export const usersTable = (db: AnyDb) => db.from('users')
export const waMessagesTable = (db: AnyDb) => db.from('wa_messages')
export const emailAttachmentsBucket = (db: AnyDb) => db.storage.from('email-attachments')
export const whatsappMediaBucket = (db: AnyDb) => db.storage.from('whatsapp-media')

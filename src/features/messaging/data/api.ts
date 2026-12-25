// Database functions the e-mail, learning and WhatsApp API routes call (server side, any Supabase client).
// Routes call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { AnyDb, RpcArgs } from '@/infra/supabase/types'
import type { TablesInsert, TablesUpdate } from '@/infra/supabase/database.types'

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

/** public.fn_whatsapp_status: does WhatsApp work, and on which number */
export const whatsappStatus = (db: AnyDb) => db.rpc('fn_whatsapp_status')

/** public.fn_set_whatsapp: save the keys (Portal Super Admin and Portal Admins) */
export const setWhatsapp = (db: AnyDb, args: RpcArgs<'fn_set_whatsapp'>) => db.rpc('fn_set_whatsapp', args)

/** public.fn_wecom_status */
export const wecomStatus = (db: AnyDb) => db.rpc('fn_wecom_status')

/** public.fn_set_wecom: save the keys (Portal Super Admin and Portal Admins) */
export const setWecom = (db: AnyDb, args: RpcArgs<'fn_set_wecom'>) => db.rpc('fn_set_wecom', args)

/** public.fn_set_wecom_account: which organization an account belongs to */
export const setWecomAccount = (db: AnyDb, args: RpcArgs<'fn_set_wecom_account'>) =>
  db.rpc('fn_set_wecom_account', args)

/** public.fn_wecom_send_start: checks an answer and writes it down; the server then sends it */
export const wecomSendStart = (db: AnyDb, args: RpcArgs<'fn_wecom_send_start'>) => db.rpc('fn_wecom_send_start', args)

/** public.is_platform_admin */
export const callerIsPlatformAdmin = (db: AnyDb) => db.rpc('is_platform_admin')

/** public.fn_wa_user_by_phone */
export const waUserByPhone = (db: AnyDb, args: RpcArgs<'fn_wa_user_by_phone'>) => db.rpc('fn_wa_user_by_phone', args)

// Tables and storage buckets the e-mail, learning and WhatsApp API routes read and write. A route starts its query
// from one of these instead of .from() / .storage (docs/adr/0006-data-access.md).
const agentEmailThreadsTable = (db: AnyDb) => db.from('agent_email_threads')
const emailFoldersTable = (db: AnyDb) => db.from('email_folders')
const emailMessagesTable = (db: AnyDb) => db.from('email_messages')
const emailThreadsTable = (db: AnyDb) => db.from('email_threads')
const waMessagesTable = (db: AnyDb) => db.from('wa_messages')
const emailAttachmentsBucket = (db: AnyDb) => db.storage.from('email-attachments')

// Reads and changes that one route or screen needs, each under its own name.
/** The e-mail conversation of an agent */
export const agentThread = (db: AnyDb, id: string) =>
  agentEmailThreadsTable(db).select('thread_id').eq('id', id).maybeSingle()

/** The ids an answer to this conversation refers to */
export const lastMessageIds = (db: AnyDb, thread: string) =>
  emailMessagesTable(db)
    .select('message_id_header,references_ids')
    .eq('thread_id', thread)
    .order('sent_at', { ascending: false })
    .limit(1)
    .maybeSingle()

export const messageIdsOf = (db: AnyDb, thread: string) =>
  emailMessagesTable(db).select('message_id_header,is_sent').eq('thread_id', thread)

export const folderById = (db: AnyDb, id: string) =>
  emailFoldersTable(db).select('id,name,mailbox_id,user_mailbox_id,imap_path').eq('id', id).maybeSingle()

export const updateFolder = (db: AnyDb, id: string, patch: TablesUpdate<'email_folders'>) =>
  emailFoldersTable(db).update(patch).eq('id', id)

export const createFolder = (db: AnyDb, row: TablesInsert<'email_folders'>) =>
  emailFoldersTable(db).insert(row).select('id,name,mailbox_id,user_mailbox_id,imap_path').single()

export const renameFolder = (db: AnyDb, id: string, name: string) => emailFoldersTable(db).update({ name }).eq('id', id)

export const threadsInFolder = (db: AnyDb, folder: string) => emailThreadsTable(db).select('id').eq('folder_id', folder)

export const deleteFolder = (db: AnyDb, id: string) => emailFoldersTable(db).delete().eq('id', id)

/** The folder and mailbox of a conversation */
export const threadPlace = (db: AnyDb, thread: string) =>
  emailThreadsTable(db).select('id,folder_id,mailbox_id,user_mailbox_id').eq('id', thread).maybeSingle()

export const moveThread = (db: AnyDb, thread: string, folder: string | null) =>
  emailThreadsTable(db).update({ folder_id: folder }).eq('id', thread)

/** The mailbox of a conversation */
export const threadMailbox = (db: AnyDb, thread: string) =>
  emailThreadsTable(db).select('id,mailbox_id,user_mailbox_id').eq('id', thread).maybeSingle()

export const downloadAttachment = (db: AnyDb, path: string) => emailAttachmentsBucket(db).download(path)

export const messageAttachments = (db: AnyDb, id: string) =>
  emailMessagesTable(db).select('attachments,thread_id').eq('id', id).maybeSingle()

export const uploadAttachment = (db: AnyDb, path: string, content: Buffer, mime: string) =>
  emailAttachmentsBucket(db).upload(path, content, { contentType: mime, upsert: true })

export const removeAttachment = (db: AnyDb, path: string) => emailAttachmentsBucket(db).remove([path])

export const setMessageAttachments = (
  db: AnyDb,
  id: string,
  attachments: TablesUpdate<'email_messages'>['attachments'],
) => emailMessagesTable(db).update({ attachments: attachments }).eq('id', id)

/** WhatsApp messages that wait to be sent, oldest first */
export const queuedMessages = (db: AnyDb) =>
  waMessagesTable(db)
    .select('id, phone, body, payload, created_at, user_id')
    .eq('status', 'queued')
    .eq('direction', 'out')
    .order('created_at')
    .limit(40)

/** WhatsApp is not connected: the messages wait for the set-up */
export const holdMessages = (db: AnyDb, ids: string[]) =>
  waMessagesTable(db).update({ status: 'waiting_setup', error: 'WhatsApp is not connected yet' }).in('id', ids)

/** One sender takes the message; the answer is empty when another one was first */
export const claimMessage = (db: AnyDb, id: string) =>
  waMessagesTable(db).update({ status: 'sending' }).eq('id', id).eq('status', 'queued').select('id')

/** How many messages came from this phone since then */
export const messagesFromSince = (db: AnyDb, phone: string, since: string) =>
  waMessagesTable(db)
    .select('id', { count: 'exact', head: true })
    .eq('phone', phone)
    .eq('direction', 'in')
    .gte('created_at', since)

export const markSent = (db: AnyDb, id: string, waId: string | undefined) =>
  waMessagesTable(db)
    .update({ status: 'sent', wa_id: waId, sent_at: new Date().toISOString(), error: null })
    .eq('id', id)

export const markFailed = (db: AnyDb, id: string, error: string) =>
  waMessagesTable(db).update({ status: 'failed', error: error }).eq('id', id)

/** The language of each of these people, by the id of the person */
export async function languagesOf(db: AnyDb, ids: string[]): Promise<Record<string, string | null>> {
  const { data } = await db
    .from('users')
    .select('id, language')
    .in('id', [...new Set(ids)])
  return Object.fromEntries((data ?? []).map(u => [u.id, u.language]))
}

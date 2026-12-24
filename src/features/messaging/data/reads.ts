// Reads for the inbox, mailbox setup and WhatsApp screens. Components call these instead of .from()
// (docs/adr/0006-data-access.md). Each returns the query unchanged, so a caller may add filters.
import type { Db } from '@/infra/supabase/types'

const THREAD =
  'id,mailbox_id,user_mailbox_id,subject,from_address,snippet,last_message_at,message_count,has_attachments,is_read,is_archived,folder_id,initiated_by_agent'
const AGENT =
  'id,thread_id,status,intent,shipment_id,sent_at,expires_at,follow_up_count,escalation_reason,reply_parsed,taken_over_at'
const MESSAGE =
  'id,from_address,from_name,to_addresses,cc_addresses,subject,body_html,body_text,sent_at,is_sent,sent_by_agent,message_id_header,attachments'
const MAILBOX =
  'id,email_address,display_name,provider,imap_host,imap_port,imap_use_ssl,smtp_host,smtp_port,smtp_use_ssl,username,sync_status,sync_error,last_synced_at,is_active'

// --- inbox
export const emailFolders = (db: Db) =>
  db
    .from('email_folders')
    .select('id,name,mailbox_id,user_mailbox_id,display_order')
    .order('display_order')
    .order('name')

/** Open (not archived) threads, newest first, at most 300. */
export const openThreads = (db: Db) =>
  db
    .from('email_threads')
    .select(THREAD)
    .eq('is_archived', false)
    .order('last_message_at', { ascending: false })
    .limit(300)

export const threadById = (db: Db, id: string) => db.from('email_threads').select(THREAD).eq('id', id).maybeSingle()

/** Thread ids of the newest 1000 messages that are not archived (caller filters sent / received, and the thread). */
export const recentMessageThreads = (db: Db) =>
  db
    .from('email_messages')
    .select('thread_id,email_threads!inner(id)')
    .eq('email_threads.is_archived', false)
    .order('sent_at', { ascending: false })
    .limit(1000)

export const threadMessages = (db: Db, threadId: string) =>
  db.from('email_messages').select(MESSAGE).eq('thread_id', threadId).order('sent_at', { ascending: true })

export const linkedThreads = (db: Db, threadIds: string[]) =>
  db.from('shipment_email_links').select('thread_id').in('thread_id', threadIds)

export const threadShipmentLinks = (db: Db, threadId: string) =>
  db.from('shipment_email_links').select('id,shipment_id,linked_by_agent_id,via_link_id').eq('thread_id', threadId)

export const agentThreadsOf = (db: Db, threadIds: string[]) =>
  db.from('agent_email_threads').select(AGENT).in('thread_id', threadIds)

export const agentThreadOf = (db: Db, threadId: string) =>
  db.from('agent_email_threads').select(AGENT).eq('thread_id', threadId).maybeSingle()

/** Agent follow-ups waiting for approval. */
export const pendingAgentMail = (db: Db, agentThreadIds: string[]) =>
  db
    .from('agent_email_outbox')
    .select('id,agent_thread_id,subject,body_html,created_at')
    .eq('status', 'needs_approval')
    .in('agent_thread_id', agentThreadIds)

export const shipmentRefs = (db: Db, ids: string[]) => db.from('shipments').select('id,reference').in('id', ids)

/** Newest 10 shipments for the "link to shipment" picker (caller adds the search filter). */
export const recentShipments = (db: Db) =>
  db
    .from('v_shipments')
    .select('id,reference,module_code,counterparty_name')
    .order('created_at', { ascending: false })
    .limit(10)

// --- mailbox setup
export const myMailbox = (db: Db) => db.from('user_mailboxes').select(MAILBOX).maybeSingle()
export const companyMailboxes = (db: Db, companyId: string) =>
  db
    .from('organization_mailboxes')
    .select(MAILBOX + ',function_id')
    .eq('organization_id', companyId)
export const companyDepartments = (db: Db, companyId: string) =>
  db
    .from('departments')
    .select('id,name,display_order,is_active')
    .eq('organization_id', companyId)
    .order('display_order')
    .order('name')
export const companyFunctions = (db: Db, companyId: string) =>
  db
    .from('functions')
    .select('id,name,module_code,department_id,display_order,is_active')
    .eq('organization_id', companyId)
    .order('display_order')
    .order('name')

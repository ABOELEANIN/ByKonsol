// Database and storage calls for the e-mails and WhatsApp messages of a shipment.
import type { Db } from '@/infra/supabase/types'

const THREAD_COLS = 'id,subject,from_address,last_message_at,message_count,user_mailbox_id,is_read'

/** public.wa_messages: the latest 100 WhatsApp and WeCom messages of the shipment. */
export const listWhatsApp = (db: Db, shipmentId: string) =>
  db
    .from('wa_messages')
    .select(
      'id, channel, direction, body, event, created_at, phone, media_name, media_path, users(full_name), wecom_contacts(nickname, display_name)',
    )
    .eq('shipment_id', shipmentId)
    .order('created_at', { ascending: false })
    .limit(100)

/** Storage bucket whatsapp-media: a link valid for 5 minutes. */
export const whatsAppMediaUrl = (db: Db, path: string) => db.storage.from('whatsapp-media').createSignedUrl(path, 300)

/** public.shipment_email_links: e-mail conversations linked to the shipment. */
export const listEmailLinks = (db: Db, shipmentId: string) =>
  db
    .from('shipment_email_links')
    .select('id,thread_id,linked_at,linked_by_agent_id,linked_by_user_id,via_link_id')
    .eq('shipment_id', shipmentId)
    .order('linked_at', { ascending: false })

/** public.agent_email_threads: conversations the e-mail agent handles for the shipment. */
export const listAgentThreads = (db: Db, shipmentId: string) =>
  db.from('agent_email_threads').select('id,thread_id,status,intent,escalation_reason').eq('shipment_id', shipmentId)

/** public.email_threads: conversations by id. */
export const getEmailThreads = (db: Db, ids: string[]) => db.from('email_threads').select(THREAD_COLS).in('id', ids)

/** public.email_threads: the 15 latest conversations whose subject or sender matches. */
export function searchEmailThreads(db: Db, q: string) {
  let qq = db.from('email_threads').select(THREAD_COLS).order('last_message_at', { ascending: false }).limit(15)
  const s = q.trim().replace(/[%,()]/g, ' ')
  if (s) qq = qq.or(`subject.ilike.%${s}%,from_address.ilike.%${s}%`)
  return qq
}

/** public.fn_email_link_shipments: links a conversation (all its e-mails) to the shipment. */
export const linkEmail = (db: Db, threadId: string, shipmentId: string) =>
  db.rpc('fn_email_link_shipments', { p_thread: threadId, p_shipments: [shipmentId] })

/** public.fn_email_unlink_shipment: removes the link (only who linked it, or an admin). */
export const unlinkEmail = (db: Db, threadId: string, shipmentId: string) =>
  db.rpc('fn_email_unlink_shipment', { p_thread: threadId, p_shipment: shipmentId })

/** public.fn_agent_email_take_over: a person takes the conversation over from the e-mail agent. */
export const takeOverEmail = (db: Db, agentThreadId: string) =>
  db.rpc('fn_agent_email_take_over', { p_agent_thread: agentThreadId })

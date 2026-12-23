// WECOM screen: conversations, messages, who a person is, filing, files.
// Components call these instead of .from() / .rpc() / .storage (docs/adr/0006-data-access.md).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_wecom_conversations: newest first */
export const wecomConversations = (db: Db) => db.rpc('fn_wecom_conversations', {})

/** public.wa_messages: the latest 300 of one conversation, newest first */
export const wecomMessages = (db: Db, contact: string) =>
  db
    .from('wa_messages')
    .select(
      'id, direction, kind, body, status, error, event, created_at, media_id, media_name, media_path, users(full_name)',
    )
    .eq('wecom_contact_id', contact)
    .order('created_at', { ascending: false })
    .limit(300)

/** public.wecom_accounts: the account of the organization, with the link that opens the chat */
export const myWecomAccounts = (db: Db) =>
  db.from('wecom_accounts').select('id, name, link_url').not('organization_id', 'is', null).order('name').limit(50)

/** public.partner_contacts: the people at external organizations */
export const wecomPeople = (db: Db, organization: string) =>
  db
    .from('partner_contacts')
    .select('id, full_name, email')
    .eq('tenant_id', organization)
    .eq('is_active', true)
    .order('full_name')
    .limit(1000)

/** public.fn_wecom_contact_save */
export const saveWecomContact = (db: Db, args: RpcArgs<'fn_wecom_contact_save'>) =>
  db.rpc('fn_wecom_contact_save', args)

/** public.fn_wecom_file: an empty reference stops filing */
export const fileWecom = (db: Db, args: RpcArgs<'fn_wecom_file'>) => db.rpc('fn_wecom_file', args)

/** Storage bucket whatsapp-media: a file on its way out */
export const uploadWecomFile = (db: Db, path: string, file: File) =>
  db.storage.from('whatsapp-media').upload(path, file, { contentType: file.type || undefined })

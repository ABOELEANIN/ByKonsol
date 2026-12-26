// Database functions for messaging: mailboxes, mail sync, mail sign-in settings, agent e-mail, shipment links, WhatsApp.
// Components call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_agent_email_approve */
export const agentEmailApprove = (db: Db, args: RpcArgs<'fn_agent_email_approve'>) =>
  db.rpc('fn_agent_email_approve', args)

/** public.fn_agent_email_take_over */
export const agentEmailTakeOver = (db: Db, args: RpcArgs<'fn_agent_email_take_over'>) =>
  db.rpc('fn_agent_email_take_over', args)

/** public.fn_email_disconnect */
export const emailDisconnect = (db: Db, args: RpcArgs<'fn_email_disconnect'>) => db.rpc('fn_email_disconnect', args)

/** public.fn_email_link_shipments */
export const emailLinkShipments = (db: Db, args: RpcArgs<'fn_email_link_shipments'>) =>
  db.rpc('fn_email_link_shipments', args)

/** public.fn_email_my_mailboxes, by name: the inbox opens the first shared one, and that must be the same one every time */
export const emailMyMailboxes = (db: Db) =>
  db.rpc('fn_email_my_mailboxes').order('function_name').order('email_address')

/** public.fn_email_save_imap */
export const emailSaveImap = (db: Db, args: RpcArgs<'fn_email_save_imap'>) => db.rpc('fn_email_save_imap', args)

/** public.fn_email_sync_now */
export const emailSyncNow = (db: Db, args: RpcArgs<'fn_email_sync_now'>) => db.rpc('fn_email_sync_now', args)

/** public.fn_email_unlink_shipment */
export const emailUnlinkShipment = (db: Db, args: RpcArgs<'fn_email_unlink_shipment'>) =>
  db.rpc('fn_email_unlink_shipment', args)

/** public.fn_google_oauth_status */
export const googleOauthStatus = (db: Db) => db.rpc('fn_google_oauth_status')

/** public.fn_microsoft_oauth_status */
export const microsoftOauthStatus = (db: Db) => db.rpc('fn_microsoft_oauth_status')

/** public.is_platform_admin */
export const amIPlatformAdmin = (db: Db) => db.rpc('is_platform_admin')

/** public.fn_set_google_oauth / public.fn_set_microsoft_oauth: save the mail sign-in app id and secret. */
export const setOauthClient = (db: Db, provider: 'google' | 'microsoft', args: RpcArgs<'fn_set_google_oauth'>) =>
  db.rpc(provider === 'google' ? 'fn_set_google_oauth' : 'fn_set_microsoft_oauth', args)

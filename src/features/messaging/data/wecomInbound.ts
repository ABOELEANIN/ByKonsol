// WeCom messages, server side with the service role: what the sync and the sender read and write.
import type { AnyDb } from '@/infra/supabase/types'

const accounts = (db: AnyDb) => db.from('wecom_accounts')

/** public.fn_wecom_callback_seen: WeCom has checked our address */
export const callbackSeen = (db: AnyDb) => db.rpc('fn_wecom_callback_seen')

/** public.wecom_accounts: the accounts in use, or one of them */
export async function accountsInUse(db: AnyDb, openKfid?: string) {
  const all = accounts(db)
    .select('id, open_kfid, organization_id, sync_cursor')
    .not('organization_id', 'is', null)
    .order('synced_at', { nullsFirst: true })
  const { data, error } = await (openKfid ? all.eq('open_kfid', openKfid) : all)
  if (error) throw new Error(`wecom_accounts cannot be read (${error.code})`)
  return data
}

/** public.wecom_accounts: every account that was ever chosen, for WECOM SETUP */
export const knownAccounts = (db: AnyDb) =>
  accounts(db).select('open_kfid, name, organization_id, link_url, sync_error')

/** public.wecom_accounts: how far the messages were fetched */
export const saveCursor = (db: AnyDb, id: string, cursor: string) =>
  accounts(db).update({ sync_cursor: cursor }).eq('id', id)

/** public.wecom_accounts: when the messages were fetched, and what went wrong */
export const saveSynced = (db: AnyDb, id: string, error: string | null) =>
  accounts(db).update({ synced_at: new Date().toISOString(), sync_error: error }).eq('id', id)

/** public.fn_wecom_save: false when the message was here already. A failure throws, so that the sync stops before it. */
export async function saveWecomMessage(db: AnyDb, account: string, message: Record<string, string | number | null>) {
  const { data, error } = await db.rpc('fn_wecom_save', { p_account: account, p_message: message })
  if (error) throw new Error(`The WeCom message was not saved (${error.code})`)
  return data === true
}

/** Storage bucket whatsapp-media: the file a manager put in the outbox */
export const outboxFile = (db: AnyDb, path: string) => db.storage.from('whatsapp-media').download(path)

// WhatsApp screen: my linked phone, messages, link / unlink, alerts, media links.
// Components call these instead of .from() / .rpc() / .storage (docs/adr/0006-data-access.md).
import type { Db, RpcArgs } from '@/infra/supabase/types'

/** public.fn_wa_link_start */
export const waLinkStart = (db: Db, args: RpcArgs<'fn_wa_link_start'>) => db.rpc('fn_wa_link_start', args)

/** public.fn_wa_set_alerts */
export const waSetAlerts = (db: Db, args: RpcArgs<'fn_wa_set_alerts'>) => db.rpc('fn_wa_set_alerts', args)

/** public.fn_wa_unlink */
export const waUnlink = (db: Db) => db.rpc('fn_wa_unlink')

export const myWhatsApp = (db: Db, userId: string) =>
  db.from('user_whatsapp').select('phone, verified_at, alerts').eq('user_id', userId).maybeSingle()
export const whatsAppMessages = (db: Db) =>
  db
    .from('wa_messages')
    .select(
      'id, direction, kind, body, status, event, created_at, phone, media_name, media_path, shipment_id, user_id, shipments(reference), users(full_name)',
    )
    .eq('channel', 'whatsapp')
    .order('created_at', { ascending: false })
    .limit(300)

/** A 5-minute link to a WhatsApp photo or file. */
export const whatsAppMediaUrl = (db: Db, path: string) => db.storage.from('whatsapp-media').createSignedUrl(path, 300)

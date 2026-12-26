// WhatsApp messages that people send to ByKONSOL: what the webhook reads and writes (server side, service role).
import { found, needed } from '@/shared/lib/answers'
import type { AnyDb } from '@/infra/supabase/types'
import type { Database } from '@/infra/supabase/database.types'

export type WaRow = Omit<Database['public']['Tables']['wa_messages']['Insert'], 'direction' | 'phone'> & {
  direction: string
  phone: string
}

const UNIQUE_VIOLATION = '23505'

/**
 * Saves an incoming message in public.wa_messages. The unique wa_id decides who handles it: true for the first delivery,
 * false when Meta delivered the same message before or at the same moment. Any other failure throws.
 */
export async function saveIncoming(db: AnyDb, row: WaRow): Promise<boolean> {
  const { error } = await db.from('wa_messages').insert(row)
  if (!error) return true
  if (error.code === UNIQUE_VIOLATION) return false
  throw new Error(`wa_messages insert failed (${error.code})`)
}

/** public.wa_messages: who sent a message, known only after it was saved (linking a phone). */
export const saveSender = (db: AnyDb, waId: string, who: { user_id: string; organization_id: string }) =>
  db
    .from('wa_messages')
    .update({ user_id: who.user_id, organization_id: who.organization_id || null })
    .eq('wa_id', waId)

/** public.wa_messages: our answer to a message. */
export const saveReply = (db: AnyDb, row: WaRow) => db.from('wa_messages').insert(row)

/** public.wa_messages: is this message already here? Saves the work for a late second delivery; saveIncoming() decides. */
export async function alreadySaved(db: AnyDb, waId: string): Promise<boolean> {
  const { count } = await db.from('wa_messages').select('id', { count: 'exact', head: true }).eq('wa_id', waId)
  return !!count
}

/** public.wa_messages: sent, delivered, read or failed, as Meta reports it. */
export const saveDeliveryStatus = (db: AnyDb, waId: string, status: string, error: string | null) =>
  db.from('wa_messages').update({ status, error }).eq('wa_id', waId)

/** public.shipment_steps: the shipment of a step. */
export async function stepShipment(db: AnyDb, stepId: string) {
  return found(await db.from('shipment_steps').select('id, shipment_id').eq('id', stepId).maybeSingle())
}

/** public.wa_messages: the shipment of the message somebody replied to. */
export async function shipmentOfMessage(db: AnyDb, waId: string) {
  return needed(await db.from('wa_messages').select('shipment_id, shipment_step_id').eq('wa_id', waId).maybeSingle())
}

/** public.wa_messages: the last shipment this phone filed something on since `since`. */
export async function lastShipmentOfPhone(db: AnyDb, phone: string, since: Date): Promise<string | null> {
  const last = await db
    .from('wa_messages')
    .select('shipment_id')
    .eq('phone', phone)
    .eq('direction', 'in')
    .not('shipment_id', 'is', null)
    .gte('created_at', since.toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  return needed(last)?.shipment_id || null
}

/** public.shipments: the reference people know a shipment by. */
export async function shipmentReference(db: AnyDb, id: string): Promise<string | null> {
  const { data } = await db.from('shipments').select('reference').eq('id', id).maybeSingle()
  return data?.reference || null
}

/** Storage bucket whatsapp-media. True when the file is there, also when an earlier delivery of the message stored it. */
export async function storeMedia(db: AnyDb, path: string, file: { data: ArrayBuffer; mime: string }): Promise<boolean> {
  const { error } = await db.storage
    .from('whatsapp-media')
    .upload(path, file.data, { contentType: file.mime, upsert: false })
  return !error || /already exists/i.test(error.message)
}

// Sends an answer that public.fn_wecom_send_start has checked and written down, and notes what became of it.
import type { AnyDb } from '@/infra/supabase/types'
import { markFailed, markSent } from '../data/api'
import { outboxFile } from '../data/wecomInbound'
import { kfSendFile, kfSendText, wecomKeys } from './wecom'

export type Started = { id: string; open_kfid: string; external_userid: string }
type Outgoing = { text: string; path: string; name: string; mime: string }

async function deliver(db: AnyDb, to: Started, m: Outgoing): Promise<{ id?: string; error?: string }> {
  const keys = await wecomKeys()
  if (!keys?.secret) return { error: 'WeCom is not connected yet' }
  if (!m.path) return kfSendText(keys, to, m.text)
  const { data } = await outboxFile(db, m.path)
  if (!data) return { error: 'The file was not found. Please add it again' }
  return kfSendFile(keys, to, { data, mime: m.mime, name: m.name || 'file' })
}

/** The reason when it was not sent, null when it was. */
export async function sendAnswer(db: AnyDb, to: Started, m: Outgoing): Promise<string | null> {
  const r = await deliver(db, to, m).catch(() => ({ error: 'WeCom did not answer', id: undefined }))
  if (r.error) {
    await markFailed(db, to.id, r.error)
    return r.error
  }
  await markSent(db, to.id, r.id)
  return null
}

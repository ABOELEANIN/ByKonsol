import { errorText } from '@/shared/lib/format'
import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { refuse } from '@/infra/http/refuse'
import { SITE, sendButtons, sendTemplate, sendText, waKeys } from '@/features/messaging/whatsappServer'
import {
  emailSecretOk,
  queuedMessages,
  holdMessages,
  claimMessage,
  messagesFromSince,
  markSent,
  markFailed,
} from '@/features/messaging/api'

/**
 * Sends queued WhatsApp alerts. Called by the database when alerts are queued (and every 2 minutes).
 * Takes no input: it only ever sends what the portal itself queued.
 * Only the database may call it: it sends the shared worker secret (x-email-secret, vault email_sync_secret).
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function run() {
  const db = createAdminClient()
  const { data: queued } = await queuedMessages(db)
  if (!queued?.length) return { sent: 0 }
  if (!(await waKeys())) {
    await holdMessages(
      db,
      queued.map(q => q.id),
    )
    return { sent: 0, waiting_setup: queued.length }
  }
  let sent = 0,
    failed = 0
  const windowOpen: Record<string, boolean> = {}
  // only WeCom messages have no phone, and those never wait in this queue
  for (const { phone, ...q } of queued.flatMap(q => (q.phone ? [{ ...q, phone: q.phone }] : []))) {
    // claim it, so two runs never send the same alert
    const { data: claimed } = await claimMessage(db, q.id)
    if (!claimed?.length) continue
    if (windowOpen[phone] === undefined) {
      const since = new Date(Date.now() - 23.5 * 3600 * 1000).toISOString()
      const { count } = await messagesFromSince(db, phone, since)
      windowOpen[phone] = (count || 0) > 0
    }
    const p = (q.payload || {}) as {
      url?: string
      buttons?: { id: string; title: string }[]
      template?: string
      params?: string[]
    }
    const link = p.url ? `${SITE}${p.url}` : ''
    let r: { id?: string; error?: string }
    if (windowOpen[phone]) {
      const text = `${q.body || ''}${link ? `\n\nOpen: ${link}` : ''}`
      r = p.buttons?.length ? await sendButtons(phone, text, p.buttons) : await sendText(phone, text)
    } else {
      r = await sendTemplate(phone, p.template || 'byk_notice', p.params || [q.body || ''], p.buttons || [])
    }
    if (r.id) {
      sent++
      await markSent(db, q.id, r.id)
    } else {
      failed++
      await markFailed(db, q.id, r.error || 'Not sent')
    }
  }
  return { sent, failed }
}

export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-email-secret') || ''
  if (!secret) return refuse('Not allowed', 401)
  const { data: ok } = await emailSecretOk(createAdminClient(), { p_secret: secret })
  if (ok !== true) return refuse('Not allowed', 401)
  try {
    return NextResponse.json(await run())
  } catch (e) {
    return refuse(errorText(e) || 'failed', 500)
  }
}

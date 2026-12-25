import { errorText } from '@/shared/lib/format'
import { NextResponse, type NextRequest } from 'next/server'
import { speaker } from '@/infra/i18n/speaker'
import { createAdminClient } from '@/infra/supabase/admin'
import { refuse } from '@/infra/http/refuse'
import { sendButtons, sendTemplate, sendText, waKeys } from '@/features/messaging/whatsappServer'
import { SITE } from '@/infra/http/site'
import {
  emailSecretOk,
  languagesOf,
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

type Db = ReturnType<typeof createAdminClient>
type Payload = {
  url?: string
  buttons?: { id: string; title: string }[]
  template?: string
  params?: string[]
}

/** WhatsApp takes free text only within a day of the last message of a person; asked once for each phone */
const windows = (db: Db) => {
  const open: Record<string, boolean> = {}
  return async (phone: string) => {
    if (open[phone] === undefined) {
      const since = new Date(Date.now() - 23.5 * 3600 * 1000).toISOString()
      const { count } = await messagesFromSince(db, phone, since)
      open[phone] = (count || 0) > 0
    }
    return open[phone]
  }
}
type Alert = { phone: string; body: string; given: Payload | null; language: string | null | undefined }
async function sendAlert(a: Alert, free: boolean) {
  const { phone, given } = a
  const say = await speaker(a.language)
  const body = say(a.body)
  const p = given || {}
  // WhatsApp takes no more than 20 letters on a button
  const buttons = (p.buttons || []).map(b => ({ ...b, title: say(b.title).length > 20 ? b.title : say(b.title) }))
  if (!free) return sendTemplate(phone, p.template || 'byk_notice', p.params?.map(say) || [body], buttons)
  const text = p.url ? `${body}\n\n${say('Open in MyLogistics:')} ${SITE}${p.url}` : body
  return buttons.length ? sendButtons(phone, text, buttons) : sendText(phone, text)
}

async function run() {
  const db = createAdminClient()
  const { data: queued } = await queuedMessages(db)
  if (!queued?.length) return { sent: 0 }
  const ids = queued.map(q => q.id)
  if (await waKeys()) return sendAll(db, queued)
  await holdMessages(db, ids)
  return { sent: 0, waiting_setup: ids.length }
}

type Queued = NonNullable<Awaited<ReturnType<typeof queuedMessages>>['data']>
async function sendAll(db: Db, queued: Queued) {
  const isOpen = windows(db)
  const languages = await languagesOf(
    db,
    queued.flatMap(q => q.user_id || []),
  )
  let sent = 0
  let failed = 0
  // only WeCom messages have no phone, and those never wait in this queue
  for (const { phone, ...q } of queued.flatMap(q => (q.phone ? [{ ...q, phone: q.phone }] : []))) {
    // claim it, so two runs never send the same alert
    const { data: claimed } = await claimMessage(db, q.id)
    if (!claimed?.length) continue
    const alert = {
      phone,
      body: q.body || '',
      given: q.payload as Payload | null,
      language: languages[q.user_id || ''],
    }
    const r = await sendAlert(alert, await isOpen(phone))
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

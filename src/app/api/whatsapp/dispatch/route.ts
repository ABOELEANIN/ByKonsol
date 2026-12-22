import { errorText } from '@/shared/lib/format'
import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { SITE, sendButtons, sendTemplate, sendText, waReady } from '@/features/messaging/whatsappServer'
import { emailSecretOk, waMessagesTable } from '@/features/messaging/api'

/**
 * Sends queued WhatsApp alerts. Called by the database when alerts are queued (and every 2 minutes).
 * Takes no input: it only ever sends what the portal itself queued.
 * Only the database may call it: it sends the shared worker secret (x-email-secret, vault email_sync_secret).
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function run() {
  const db = createAdminClient()
  const { data: queued } = await waMessagesTable(db)
    .select('id, phone, body, payload, created_at')
    .eq('status', 'queued')
    .eq('direction', 'out')
    .order('created_at')
    .limit(40)
  if (!queued?.length) return { sent: 0 }
  if (!waReady()) {
    await waMessagesTable(db)
      .update({ status: 'waiting_setup', error: 'WhatsApp is not connected yet' })
      .in(
        'id',
        queued.map(q => q.id),
      )
    return { sent: 0, waiting_setup: queued.length }
  }
  let sent = 0,
    failed = 0
  const windowOpen: Record<string, boolean> = {}
  for (const q of queued) {
    // claim it, so two runs never send the same alert
    const { data: claimed } = await waMessagesTable(db)
      .update({ status: 'sending' })
      .eq('id', q.id)
      .eq('status', 'queued')
      .select('id')
    if (!claimed?.length) continue
    if (windowOpen[q.phone] === undefined) {
      const since = new Date(Date.now() - 23.5 * 3600 * 1000).toISOString()
      const { count } = await waMessagesTable(db)
        .select('id', { count: 'exact', head: true })
        .eq('phone', q.phone)
        .eq('direction', 'in')
        .gte('created_at', since)
      windowOpen[q.phone] = (count || 0) > 0
    }
    const p = (q.payload || {}) as {
      url?: string
      buttons?: { id: string; title: string }[]
      template?: string
      params?: string[]
    }
    const link = p.url ? `${SITE}${p.url}` : ''
    let r: { id?: string; error?: string }
    if (windowOpen[q.phone]) {
      const text = `${q.body || ''}${link ? `\n\nOpen: ${link}` : ''}`
      r = p.buttons?.length ? await sendButtons(q.phone, text, p.buttons) : await sendText(q.phone, text)
    } else {
      r = await sendTemplate(q.phone, p.template || 'byk_notice', p.params || [q.body || ''], p.buttons || [])
    }
    if (r.id) {
      sent++
      await waMessagesTable(db)
        .update({ status: 'sent', wa_id: r.id, sent_at: new Date().toISOString(), error: null })
        .eq('id', q.id)
    } else {
      failed++
      await waMessagesTable(db)
        .update({ status: 'failed', error: r.error || 'Not sent' })
        .eq('id', q.id)
    }
  }
  return { sent, failed }
}

export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-email-secret') || ''
  if (!secret) return NextResponse.json({ ok: false }, { status: 401 })
  const { data: ok } = await emailSecretOk(createAdminClient(), { p_secret: secret })
  if (ok !== true) return NextResponse.json({ ok: false }, { status: 401 })
  try {
    return NextResponse.json(await run())
  } catch (e) {
    return NextResponse.json({ error: errorText(e) || 'failed' }, { status: 500 })
  }
}

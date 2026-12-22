import { errorText } from '@/shared/lib/format'
import { NextRequest, NextResponse } from 'next/server'
import { BODY_MAX_LARGE, textBody } from '@/infra/http/body'
import { createAdminClient } from '@/infra/supabase/admin'
import type { AnyDb } from '@/infra/supabase/types'
import type { Database } from '@/infra/supabase/database.types'
import { fetchMedia, sendText, validSignature, waEnv } from '@/features/messaging/whatsappServer'
import {
  shipmentStepsTable,
  shipmentsTable,
  waConfirmLink,
  waMatchShipment,
  waMessagesTable,
  waOpenShipments,
  waStepAction,
  waUserByPhone,
  whatsappMediaBucket,
} from '@/features/messaging/api'

/**
 * Meta calls this for every message people send to the ByKonsol number, every button tap,
 * and every delivery status. Each call is signed with the app secret; unsigned calls are refused.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** Meta's one-time check when the webhook is set up. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  const token = waEnv().verifyToken
  if (token && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === token) {
    return new NextResponse(q.get('hub.challenge') || '', { status: 200 })
  }
  return new NextResponse('Forbidden', { status: 403 })
}

type Who = { user_id: string; name: string; company_id: string; company: string }
const MEDIA = ['image', 'document', 'video', 'audio', 'sticker']

/** the parts of a Meta WhatsApp webhook message this route reads */
type Media = { id?: string; mime_type?: string; caption?: string; filename?: string }
type WaMessage = {
  id: string
  from?: string
  type: string
  text?: { body?: string }
  button?: { text?: string; payload?: string }
  interactive?: { button_reply?: { id?: string; title?: string } }
  context?: { id?: string }
  document?: Media
} & Record<string, unknown>
type WaHook = {
  entry?: {
    changes?: {
      value?: {
        statuses?: { id: string; status: string; errors?: { title?: string }[] }[]
        messages?: WaMessage[]
      }
    }[]
  }[]
}
type WaRow = Omit<Database['public']['Tables']['wa_messages']['Insert'], 'direction' | 'phone'> & {
  direction: string
  phone: string
}

export async function POST(req: NextRequest) {
  const raw = await textBody(req, BODY_MAX_LARGE)
  if (raw === null) return new NextResponse('Too large', { status: 413 })
  if (!validSignature(raw, req.headers.get('x-hub-signature-256')))
    return new NextResponse('Bad signature', { status: 401 })
  let body: WaHook
  try {
    body = JSON.parse(raw)
  } catch {
    return new NextResponse('Bad body', { status: 400 })
  }
  const db = createAdminClient()
  for (const entry of body?.entry || [])
    for (const change of entry?.changes || []) {
      const v = change?.value || {}
      for (const s of v.statuses || []) {
        await waMessagesTable(db)
          .update({ status: s.status, error: s.errors?.[0]?.title || null })
          .eq('wa_id', s.id)
      }
      for (const m of v.messages || []) {
        try {
          await handle(db, m)
        } catch (e) {
          console.error('wa message', m?.id, errorText(e))
        }
      }
    }
  return NextResponse.json({ ok: true })
}

async function reply(db: AnyDb, to: string, text: string, who: Who | null, replyTo?: string, shipment?: string | null) {
  const r = await sendText(to, text, replyTo)
  await waMessagesTable(db).insert({
    direction: 'out',
    company_id: who?.company_id || null,
    user_id: who?.user_id || null,
    phone: to,
    kind: 'reply',
    body: text,
    wa_id: r.id || null,
    shipment_id: shipment || null,
    status: r.id ? 'sent' : 'failed',
    error: r.error || null,
    sent_at: r.id ? new Date().toISOString() : null,
  })
}

async function handle(db: AnyDb, m: WaMessage) {
  const from: string = String(m.from || '').replace(/[^0-9]/g, '')
  if (!from || !m.id) return
  const { count } = await waMessagesTable(db).select('id', { count: 'exact', head: true }).eq('wa_id', m.id)
  if (count) return // Meta can deliver the same message twice

  const type: string = m.type
  const text: string =
    m.text?.body ||
    m.button?.text ||
    m.interactive?.button_reply?.title ||
    (m[type] as Media | undefined)?.caption ||
    ''
  const payload: string = m.button?.payload || m.interactive?.button_reply?.id || ''
  const row: WaRow = {
    direction: 'in',
    phone: from,
    kind: type,
    body: text || null,
    wa_id: m.id,
    context_wa_id: m.context?.id || null,
    status: 'received',
  }

  // 1. Linking: "LINK 123456" sent from the profile's link button
  const link = /^\s*LINK\s+(\d{6})\s*$/i.exec(m.text?.body || '')
  if (link) {
    const { data: r } = await waConfirmLink(db, { p_phone: from, p_code: link[1] })
    const ok = r?.ok
    const who: Who | null = ok ? { user_id: r.user_id, name: r.name, company_id: '', company: r.company } : null
    if (ok) {
      const { data: w } = await waUserByPhone(db, { p_phone: from })
      if (w) who!.company_id = w.company_id
    }
    await waMessagesTable(db).insert({
      ...row,
      event: 'link',
      company_id: who?.company_id || null,
      user_id: who?.user_id || null,
    })
    await reply(
      db,
      from,
      ok
        ? `✓ Linked. This WhatsApp now belongs to ${r.name} at ${r.company} in ByKonsol. Alerts will arrive here; reply to an alert to file photos or documents on that shipment.`
        : 'That code is not valid or has expired. Open your profile in ByKonsol and press LINK WHATSAPP again.',
      who,
      m.id,
    )
    return
  }

  // 2. Who is this?
  const { data: w } = await waUserByPhone(db, { p_phone: from })
  const who = w as Who | null
  if (!who) {
    await waMessagesTable(db).insert({ ...row, event: 'unknown' })
    await reply(
      db,
      from,
      'This number is not linked to a ByKonsol user. Sign in to the portal and use LINK WHATSAPP in your profile.',
      null,
      m.id,
    )
    return
  }
  row.company_id = who.company_id
  row.user_id = who.user_id

  // 3. Which shipment is it about?
  let shipment: string | null = null,
    ss: string | null = null
  if (payload.startsWith('ss:')) {
    const [, ssId, act] = payload.split(':')
    const { data: st } = await shipmentStepsTable(db).select('id, shipment_id').eq('id', ssId).maybeSingle()
    shipment = st?.shipment_id || null
    ss = st?.id || null
    if (act === 'done' && ss) {
      const { data: r } = await waStepAction(db, {
        p_user: who.user_id,
        p_ss: ss,
        p_status: 'COMPLETED',
        p_outcome: null,
      })
      await waMessagesTable(db).insert({ ...row, event: 'step_done', shipment_id: shipment, shipment_step_id: ss })
      await reply(
        db,
        from,
        r?.ok
          ? `✓ ${r.reference} · "${r.step}" marked done.`
          : `Not done: ${r?.error || 'this step cannot be completed from WhatsApp'}. Open the portal to act on it.`,
        who,
        m.id,
        shipment,
      )
      return
    }
    if (act === 'help' && ss) {
      await waMessagesTable(db).insert({ ...row, event: 'help', shipment_id: shipment, shipment_step_id: ss })
      await reply(
        db,
        from,
        'Noted. Your request for help is on the shipment in the portal. Write here what you need and it will be filed with it.',
        who,
        m.id,
        shipment,
      )
      return
    }
  }
  if (!shipment && row.context_wa_id) {
    const { data: orig } = await waMessagesTable(db)
      .select('shipment_id, shipment_step_id')
      .eq('wa_id', row.context_wa_id)
      .maybeSingle()
    shipment = orig?.shipment_id || null
    ss = orig?.shipment_step_id || null
  }
  if (!shipment && text) {
    const { data: hit } = await waMatchShipment(db, { p_company: who.company_id, p_text: text })
    shipment = hit || null
  }
  if (!shipment) {
    // within 30 minutes of a previous message filed on a shipment, keep filing there
    const since = new Date(Date.now() - 30 * 60 * 1000).toISOString()
    const { data: last } = await waMessagesTable(db)
      .select('shipment_id')
      .eq('phone', from)
      .eq('direction', 'in')
      .not('shipment_id', 'is', null)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    shipment = last?.shipment_id || null
  }

  // 4. Photos and documents go to private storage
  const media = m[type] as Media | undefined
  if (MEDIA.includes(type) && media?.id) {
    row.media_id = media.id
    row.media_mime = media.mime_type || null
    row.media_name = m.document?.filename || `${type}-${m.id.slice(-8)}`
    const file = await fetchMedia(media.id)
    if (file) {
      const safe = String(row.media_name)
        .replace(/[^A-Za-z0-9._-]+/g, '_')
        .slice(0, 80)
      const path = `${who.company_id}/${shipment || 'unfiled'}/${Date.now()}-${safe}`
      const up = await whatsappMediaBucket(db).upload(path, file.data, { contentType: file.mime, upsert: false })
      if (!up.error) row.media_path = path
    }
  }
  await waMessagesTable(db).insert({ ...row, event: 'message', shipment_id: shipment, shipment_step_id: ss })

  if (shipment) {
    const { data: s } = await shipmentsTable(db).select('reference').eq('id', shipment).maybeSingle()
    if (MEDIA.includes(type))
      await reply(db, from, `✓ Filed on ${s?.reference || 'the shipment'}.`, who, m.id, shipment)
  } else {
    const { data: open } = await waOpenShipments(db, { p_company: who.company_id })
    const refs = ((open as { reference: string | null }[] | null) || []).map(o => o.reference).filter(Boolean)
    await reply(
      db,
      from,
      `Saved in ByKonsol for ${who.company}. To file it on a shipment, reply to an alert or send the shipment reference${refs.length ? `, e.g. ${refs.slice(0, 6).join(', ')}` : ''}.`,
      who,
      m.id,
    )
  }
}

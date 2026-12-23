import { errorText } from '@/shared/lib/format'
import { NextRequest, NextResponse } from 'next/server'
import { BODY_MAX_LARGE, textBody } from '@/infra/http/body' // eslint-disable-line local/checked-input -- the signature is over the exact text
import { readQuery, text } from '@/infra/http/input'
import { createAdminClient } from '@/infra/supabase/admin'
import {
  handleIncoming,
  saveDeliveryStatus,
  validSignature,
  waKeys,
  type WaMessage,
} from '@/features/messaging/whatsappServer'

/**
 * Meta calls this for every message people send to the ByKonsol number, every button tap,
 * and every delivery status. Each call is signed with the app secret; unsigned calls are refused.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** Meta's one-time check when the webhook is set up. */
export async function GET(req: NextRequest) {
  const q = readQuery(req, { 'hub.mode': text, 'hub.verify_token': text, 'hub.challenge': text })
  const token = (await waKeys(true))?.verify_token
  if (token && q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === token) {
    return new NextResponse(q['hub.challenge'], { status: 200 })
  }
  return new NextResponse('Forbidden', { status: 403 })
}

type Status = { id: string; status: string; errors?: { title?: string }[] }
type WaHook = { entry?: { changes?: { value?: { statuses?: Status[]; messages?: WaMessage[] } }[] }[] }

export async function POST(req: NextRequest) {
  const raw = await textBody(req, BODY_MAX_LARGE)
  if (raw === null) return new NextResponse('Too large', { status: 413 })
  const secret = (await waKeys())?.app_secret || ''
  if (!validSignature(raw, req.headers.get('x-hub-signature-256'), secret))
    return new NextResponse('Bad signature', { status: 401 })
  let body: WaHook
  try {
    body = JSON.parse(raw)
  } catch {
    return new NextResponse('Bad body', { status: 400 })
  }
  const db = createAdminClient()
  const values = (body?.entry || []).flatMap(e => (e?.changes || []).map(c => c?.value || {}))
  let unsaved = 0
  for (const v of values) {
    for (const s of v.statuses || []) await saveDeliveryStatus(db, s.id, s.status, s.errors?.[0]?.title || null)
    for (const m of v.messages || []) {
      try {
        await handleIncoming(db, m)
      } catch (e) {
        unsaved++
        console.error('wa message', m?.id, errorText(e))
      }
    }
  }
  // Not 2xx = Meta delivers again later. What is already saved is not handled a second time.
  return NextResponse.json({ ok: !unsaved }, { status: unsaved ? 503 : 200 })
}

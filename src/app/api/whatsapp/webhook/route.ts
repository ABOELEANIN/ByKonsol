import { errorText } from '@/shared/lib/format'
import { NextRequest, NextResponse } from 'next/server'
import { BODY_MAX_LARGE, textBody } from '@/infra/http/body'
import { createAdminClient } from '@/infra/supabase/admin'
import {
  handleIncoming,
  saveDeliveryStatus,
  validSignature,
  waEnv,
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
  const q = req.nextUrl.searchParams
  const token = waEnv().verifyToken
  if (token && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === token) {
    return new NextResponse(q.get('hub.challenge') || '', { status: 200 })
  }
  return new NextResponse('Forbidden', { status: 403 })
}

type Status = { id: string; status: string; errors?: { title?: string }[] }
type WaHook = { entry?: { changes?: { value?: { statuses?: Status[]; messages?: WaMessage[] } }[] }[] }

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

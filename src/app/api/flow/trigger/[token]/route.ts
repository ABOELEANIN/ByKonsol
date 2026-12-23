import { NextRequest, NextResponse } from 'next/server'
import { textBody } from '@/infra/http/body' // eslint-disable-line local/checked-input -- the sender chooses the fields; the workflow stores them as sent
import { text as readText } from '@/infra/http/input'
import { createAdminClient } from '@/infra/supabase/admin'
import type { Json } from '@/infra/supabase/database.types'
import { flowWebhookStart } from '@/features/flows/api'

export const dynamic = 'force-dynamic'

/**
 * Start signal from another app: POST JSON to /api/flow/trigger/<token>.
 * The same Idempotency-Key header (or "id" / "idempotency_key" field) never starts a second run.
 */
export async function POST(req: NextRequest, props: { params: Promise<{ token: string }> }) {
  const params = await props.params
  let payload: Record<string, unknown> = {}
  const text = await textBody(req)
  if (text === null) return NextResponse.json({ ok: false, error: 'The request body is over 1 MB' }, { status: 413 })
  if (text.trim()) {
    try {
      const parsed = JSON.parse(text)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object')
      payload = parsed
    } catch {
      return NextResponse.json({ ok: false, error: 'Send a JSON object in the request body' }, { status: 400 })
    }
  }
  const key = req.headers.get('idempotency-key') || readText(payload.idempotency_key) || readText(payload.id)
  const { data, error } = await flowWebhookStart(createAdminClient(), {
    p_token: params.token,
    p_key: key,
    p_payload: payload as Json,
  })
  if (error || !data) {
    console.error('flow trigger', error?.code)
    return NextResponse.json({ ok: false, error: 'The workflow could not be started' }, { status: 500 })
  }
  if (!data.ok) return NextResponse.json(data, { status: 404 })
  return NextResponse.json(data, { status: data.duplicate ? 200 : 201 })
}

export async function GET() {
  return NextResponse.json({ ok: true, hint: 'POST a JSON object here to start the workflow.' })
}

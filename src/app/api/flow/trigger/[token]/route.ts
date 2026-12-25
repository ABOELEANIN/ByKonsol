import { NextRequest, NextResponse } from 'next/server'
import { textBody } from '@/infra/http/body' // eslint-disable-line local/checked-input -- the sender chooses the fields; the workflow stores them as sent
import { refuse } from '@/infra/http/refuse'
import { text as readText } from '@/infra/http/input'
import { createAdminClient } from '@/infra/supabase/admin'
import type { Json } from '@/infra/supabase/database.types'
import { flowWebhookStart } from '@/features/flows/api'

export const dynamic = 'force-dynamic'

// the object of a JSON text, empty when nothing was sent, null for anything else
function objectOf(text: string): Record<string, unknown> | null {
  if (!text.trim()) return {}
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

// a signal without an approved order is told so; about an unknown link nothing more is said
const notStarted = (told: { error: string; reason?: 'ORDER' }) =>
  told.reason === 'ORDER' ? refuse(told.error, 422) : refuse('Unknown or unpublished trigger link', 404)

/**
 * Start signal from another app: POST JSON to /api/flow/trigger/<token>.
 * The same Idempotency-Key header (or "id" / "idempotency_key" field) never starts a second run.
 */
export async function POST(req: NextRequest, props: { params: Promise<{ token: string }> }) {
  const params = await props.params
  const text = await textBody(req)
  if (text === null) return refuse('The request body is over 1 MB', 413)
  const payload = objectOf(text)
  if (!payload) return refuse('Send a JSON object in the request body', 400)
  const key = req.headers.get('idempotency-key') || readText(payload.idempotency_key) || readText(payload.id)
  const { data, error } = await flowWebhookStart(createAdminClient(), {
    p_token: params.token,
    p_key: key,
    p_payload: payload as Json,
  })
  if (error || !data) {
    console.error('flow trigger', error?.code)
    return refuse('The workflow could not be started', 500)
  }
  if (!data.ok) return notStarted(data)
  return NextResponse.json(data, { status: data.duplicate ? 200 : 201 })
}

export async function GET() {
  return NextResponse.json({ ok: true, hint: 'POST a JSON object here to start the workflow.' })
}

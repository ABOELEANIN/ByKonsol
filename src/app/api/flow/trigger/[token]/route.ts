import { NextRequest, NextResponse } from 'next/server'
import { textBody } from '@/infra/http/body'
import { createAdminClient } from '@/infra/supabase/admin'
import { flowTriggerWebhook, shipmentsTable } from '@/features/flows/api'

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
  const key =
    req.headers.get('idempotency-key') ||
    (payload.idempotency_key as string) ||
    (payload.id != null ? String(payload.id) : '')
  const admin = createAdminClient()
  const { data, error } = await flowTriggerWebhook(admin, {
    p_token: params.token,
    p_key: key || null,
    p_payload: payload,
  })
  if (error) {
    const unknown = /unknown or unpublished/i.test(error.message)
    return NextResponse.json({ ok: false, error: error.message }, { status: unknown ? 404 : 500 })
  }
  const { data: sh } = await shipmentsTable(admin)
    .select('reference, created_at, trigger_key')
    .eq('id', data as string)
    .maybeSingle()
  const duplicate = !!sh && Date.now() - new Date(sh.created_at as string).getTime() > 5000
  return NextResponse.json(
    { ok: true, shipment_id: data, reference: sh?.reference, duplicate },
    { status: duplicate ? 200 : 201 },
  )
}

export async function GET() {
  return NextResponse.json({ ok: true, hint: 'POST a JSON object here to start the workflow.' })
}

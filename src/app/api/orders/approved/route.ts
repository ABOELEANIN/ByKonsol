import { NextRequest, NextResponse } from 'next/server'
import { jsonBody } from '@/infra/http/body' // eslint-disable-line local/checked-input -- public.fn_orders_receive checks every field and names the one that is wrong
import { refuse } from '@/infra/http/refuse'
import { createAdminClient } from '@/infra/supabase/admin'
import type { Json } from '@/infra/supabase/database.types'
import { receiveOrder } from '@/features/orders/api'
import { recordOf } from '@/shared/lib/answers'

export const dynamic = 'force-dynamic'

type Answer = { ok: boolean; reason?: string; error?: string; duplicate?: boolean }
/** Sent again it would be refused again (409: something newer or other is here), or the message has to be put right */
const STATUS: Record<string, number> = { KEY: 401, FORMAT: 400, REPLAY: 409, STALE: 409, CONFLICT: 409 }

const refused = ({ reason = '', error = '' }: Answer) => refuse(error, STATUS[reason] ?? 422, { reason })
/** The key of the header Authorization: Bearer <key> */
const keyOf = (req: NextRequest) => /^Bearer (\S{20,200})$/i.exec(req.headers.get('authorization') || '')?.[1]

/**
 * An ERP sends one approved purchase or sales order, a new version of it, or that it was withdrawn, closed or cancelled.
 * The key of the connection stands in the header Authorization: Bearer <key>. The same message_id never counts twice.
 */
export async function POST(req: NextRequest) {
  const key = keyOf(req)
  if (!key) return refuse('Send the key of the connection in the header Authorization: Bearer <key>', 401)
  const message = await jsonBody(req, { fallback: null })
  if (!message) return refuse('Send one order as a JSON object of at most 1 MB', 400)
  const { data, error } = await receiveOrder(createAdminClient(), key, message as Json)
  const answer = recordOf<Answer>(data)
  if (error || !answer) {
    console.error('order from an ERP', error?.code)
    return refuse('The order could not be saved. Send it again.', 503)
  }
  return answer.ok ? NextResponse.json(answer, { status: answer.duplicate ? 200 : 201 }) : refused(answer)
}

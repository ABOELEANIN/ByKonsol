import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { refuse } from '@/infra/http/refuse'
import { errorText } from '@/shared/lib/format'
import { emailSecretOk } from '@/features/messaging/api'
import { syncWecom } from '@/features/messaging/wecomServer'

/**
 * Fetches new WeCom messages of every account in use. The database calls it every half hour, in case a call from WeCom was lost.
 * Only the database may call it: it sends the shared worker secret (x-email-secret, vault email_sync_secret).
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-email-secret') || ''
  if (!secret) return refuse('Not allowed', 401)
  const db = createAdminClient()
  const { data: ok } = await emailSecretOk(db, { p_secret: secret })
  if (ok !== true) return refuse('Not allowed', 401)
  try {
    return NextResponse.json(await syncWecom(db))
  } catch (e) {
    return refuse(errorText(e) || 'failed', 500)
  }
}

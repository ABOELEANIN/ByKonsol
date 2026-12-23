import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { refuse } from '@/infra/http/refuse'
import { createClient } from '@/infra/supabase/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { testProvider } from '@/features/intel'
import { readBody, text } from '@/infra/http/input'
import { intelAllGet, intelProvider } from '@/features/intel/api'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** POST /api/intel/test {"code": "OPENSKY"}: one cheap live call to check connectivity and credentials. Portal Admins only. */
export async function POST(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)
  if (!me.isPlatformAdmin) return refuse('API integrations are for Portal Admins', 403)
  const body = await readBody(req, { code: text })
  const code = body.code
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '')
    .slice(0, 30)
  const supabase = await createClient()
  const { data: p, error } = await intelProvider(supabase, { p_code: code })
  if (error || !p) return refuse('Unknown provider', 404, { detail: 'Unknown provider' })
  const { data: allOn } = await intelAllGet(supabase)
  if (allOn === false) return refuse('All APIs are switched off', 409, { detail: 'All APIs are switched off' })
  if (!p.enabled) return refuse('This API is switched off', 409, { detail: 'This API is switched off' })
  if (!p.connector_key) return NextResponse.json({ ok: false, detail: 'This provider has no connector yet' })
  const r = await testProvider(createAdminClient(), process.env, p.connector_key)
  return NextResponse.json(r)
}

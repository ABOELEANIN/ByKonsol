import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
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
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!me.isPlatformAdmin)
    return NextResponse.json({ error: 'API integrations are for Portal Admins' }, { status: 403 })
  const body = await readBody(req, { code: text })
  const code = body.code
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '')
    .slice(0, 30)
  const supabase = await createClient()
  const { data: p, error } = await intelProvider(supabase, { p_code: code })
  if (error || !p) return NextResponse.json({ ok: false, detail: 'Unknown provider' }, { status: 404 })
  const { data: allOn } = await intelAllGet(supabase)
  if (allOn === false) return NextResponse.json({ ok: false, detail: 'All APIs are switched off' }, { status: 409 })
  if (!p.enabled) return NextResponse.json({ ok: false, detail: 'This API is switched off' }, { status: 409 })
  if (!p.connector_key) return NextResponse.json({ ok: false, detail: 'This provider has no connector yet' })
  const r = await testProvider(createAdminClient(), process.env, p.connector_key)
  return NextResponse.json(r)
}

import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { createClient } from '@/infra/supabase/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { flag, numberIn, readBody, text } from '@/infra/http/input'
import {
  intelCredentialEnvNames,
  intelMarkCredentials,
  intelSetAll,
  intelSetEnabled,
  intelSetJob,
} from '@/features/intel/api'

export const dynamic = 'force-dynamic'

/**
 * POST /api/intel/admin  (Portal Admins only)
 *  {action:"enable", code, enabled, override?}       switch a provider on/off (licence check in fn_intel_set_enabled)
 *  {action:"job", job_key, enabled?, minutes?}        switch a sync job on/off or change its interval
 *  {action:"check_credentials"}                       marks each credential CONFIGURED/MISSING from env var presence (values never read out)
 */
export async function POST(req: Request) {
  const me = await getMe()
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  if (!me.isPlatformAdmin)
    return NextResponse.json({ error: 'API integrations are for Portal Admins' }, { status: 403 })
  const b = await readBody(req, {
    action: text,
    code: text,
    enabled: flag,
    override: flag,
    job_key: text,
    minutes: numberIn(0, 1_000_000),
  })
  const supabase = await createClient()

  if (b.action === 'enable') {
    const { error } = await intelSetEnabled(supabase, {
      p_code: b.code,
      p_enabled: !!b.enabled,
      p_override: !!b.override,
    })
    return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true })
  }

  if (b.action === 'all') {
    const { error } = await intelSetAll(supabase, { p_enabled: !!b.enabled })
    return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true })
  }

  if (b.action === 'job') {
    const { error } = await intelSetJob(supabase, {
      p_job_key: b.job_key,
      p_enabled: b.enabled,
      p_minutes: b.minutes,
    })
    return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true })
  }

  if (b.action === 'check_credentials') {
    const admin = createAdminClient()
    const { data: names, error } = await intelCredentialEnvNames(admin)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const present = ((names || []) as string[]).filter(n => !!process.env[n])
    const { error: e2 } = await intelMarkCredentials(admin, { p_present: present })
    return e2
      ? NextResponse.json({ error: e2.message }, { status: 500 })
      : NextResponse.json({ ok: true, configured: present.length, checked: (names || []).length })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}

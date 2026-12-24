import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { refuse } from '@/infra/http/refuse'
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

const ASK = {
  action: text,
  code: text,
  enabled: flag,
  override: flag,
  job_key: text,
  minutes: numberIn(0, 1_000_000),
}
type Asked = Awaited<ReturnType<typeof readBody<typeof ASK>>>
type Supabase = Awaited<ReturnType<typeof createClient>>

const ACTIONS: Record<string, (supabase: Supabase, b: Asked) => PromiseLike<{ error: { message: string } | null }>> = {
  enable: (supabase, b) =>
    intelSetEnabled(supabase, { p_code: b.code, p_enabled: !!b.enabled, p_override: !!b.override }),
  all: (supabase, b) => intelSetAll(supabase, { p_enabled: !!b.enabled }),
  job: (supabase, b) => intelSetJob(supabase, { p_job_key: b.job_key, p_enabled: b.enabled, p_minutes: b.minutes }),
}

async function checkCredentials() {
  const admin = createAdminClient()
  const { data, error } = await intelCredentialEnvNames(admin)
  if (error) return refuse(error.message, 500)
  const names = (data || []) as string[]
  const present = names.filter(n => !!process.env[n])
  const { error: e2 } = await intelMarkCredentials(admin, { p_present: present })
  if (e2) return refuse(e2.message, 500)
  return NextResponse.json({ ok: true, configured: present.length, checked: names.length })
}

/**
 * POST /api/intel/admin  (Portal Admins only)
 *  {action:"enable", code, enabled, override?}       switch a provider on/off (licence check in fn_intel_set_enabled)
 *  {action:"job", job_key, enabled?, minutes?}        switch a sync job on/off or change its interval
 *  {action:"check_credentials"}                       marks each credential CONFIGURED/MISSING from env var presence (values never read out)
 */
export async function POST(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)
  if (!me.isPlatformAdmin) return refuse('API integrations are for Portal Admins', 403)
  const b = await readBody(req, ASK)
  const supabase = await createClient()

  const action = Object.hasOwn(ACTIONS, b.action) ? ACTIONS[b.action] : undefined
  if (action) {
    const { error } = await action(supabase, b)
    return error ? refuse(error.message, 400) : NextResponse.json({ ok: true })
  }
  return b.action === 'check_credentials' ? checkCredentials() : refuse('Unknown action', 400)
}

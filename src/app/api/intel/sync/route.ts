import { errorText } from '@/shared/lib/format'
import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { createAdminClient } from '@/infra/supabase/admin'
import { runDueJobs } from '@/features/intel'
import { jsonBody } from '@/infra/http/body'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * POST /api/intel/sync
 *  - from pg_cron (header x-intel-cron = INTEL_CRON_SECRET): runs the jobs that are due
 *  - from a Portal Admin with {"job_key": "..."}: runs that job now ("Sync now")
 * Jobs only run when their provider is enabled. Nothing from the request reaches a provider URL.
 */
export async function POST(req: Request) {
  const secret = process.env.INTEL_CRON_SECRET
  const cronHeader = req.headers.get('x-intel-cron')
  const fromCron = !!secret && cronHeader === secret
  let jobKey: string | undefined

  if (!fromCron) {
    const me = await getMe()
    if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
    if (!me.isPlatformAdmin)
      return NextResponse.json({ error: 'API integrations are for Portal Admins' }, { status: 403 })
    const body = await jsonBody(req)
    jobKey = typeof body?.job_key === 'string' ? body.job_key.slice(0, 80) : undefined
    if (!jobKey) return NextResponse.json({ error: 'job_key is required' }, { status: 400 })
  }

  try {
    const results = await runDueJobs(createAdminClient(), process.env, { jobKey, limit: fromCron ? 4 : 1 })
    if (jobKey && !results.length)
      return NextResponse.json(
        { error: 'Job not run: this API or all APIs are switched off, or it is already running' },
        { status: 409 },
      )
    return NextResponse.json({ results })
  } catch (e) {
    return NextResponse.json({ error: String(errorText(e) || e).slice(0, 300) }, { status: 500 })
  }
}

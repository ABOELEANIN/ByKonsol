import { errorText } from '@/shared/lib/format'
import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { refuse } from '@/infra/http/refuse'
import { createAdminClient } from '@/infra/supabase/admin'
import { runDueJobs } from '@/features/intel'
import { readBody, text } from '@/infra/http/input'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// The job that a Portal Admin asks for, or why there is none.
async function askedJob(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)
  if (!me.isPlatformAdmin) return refuse('API integrations are for Portal Admins', 403)
  const jobKey = (await readBody(req, { job_key: text })).job_key.slice(0, 80)
  return jobKey || refuse('job_key is required', 400)
}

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
  const jobKey = fromCron ? undefined : await askedJob(req)
  if (jobKey instanceof Response) return jobKey

  try {
    const results = await runDueJobs(createAdminClient(), process.env, { jobKey, limit: fromCron ? 4 : 1 })
    if (jobKey && !results.length)
      return refuse('Job not run: this API or all APIs are switched off, or it is already running', 409)
    return NextResponse.json({ results })
  } catch (e) {
    return refuse(String(errorText(e) || e).slice(0, 300), 500)
  }
}

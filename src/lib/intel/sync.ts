import { errorText } from '@/shared/lib/format'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/infra/supabase/database.types'
/**
 * Sync runner: claims due jobs (public.fn_intel_claim_jobs), runs the provider
 * connector, upserts normalized rows (duplicates merge on record_key) and records
 * the result (public.fn_intel_finish_job, which backs off failed jobs exponentially).
 * Runs on the server only, with the service-role client. Never sees the browser.
 */
import { CONNECTORS, missingEnv } from './connectors'
import { redact, type Logger } from './http'
import type { ConnectorCtx, SyncResult } from './types'

type Db = SupabaseClient<Database>
type IntelUpsert = Extract<keyof Database['public']['Functions'], `fn_intel_upsert_${string}`>

type JobOutcome = { job_key: string; ok: boolean; fetched: number; inserted: number; updated: number; error?: string }

const CHUNK = 500

function dbLogger(db: Db): Logger {
  return async l => {
    await db.rpc('fn_intel_log_call', {
      p_provider: l.provider,
      p_endpoint: l.endpoint,
      p_status: l.status,
      p_ms: l.ms,
      p_consumed: l.consumed ?? 1,
      p_quota_remaining: l.quotaRemaining ?? null,
      p_error: l.error ? redact(l.error) : null,
    })
  }
}

async function save(db: Db, provider: string, r: SyncResult) {
  let inserted = 0,
    updated = 0
  const put = async (fn: IntelUpsert, rows: any[] | undefined) => {
    for (let i = 0; rows && i < rows.length; i += CHUNK) {
      const { data, error } = await db.rpc(fn, { p_provider: provider, p_rows: rows.slice(i, i + CHUNK) })
      if (error) throw new Error(`${fn}: ${error.message || error}`)
      inserted += Number(data?.inserted ?? 0)
      updated += Number(data?.updated ?? data?.changed ?? 0)
    }
  }
  await put('fn_intel_upsert_aviation', r.aviation)
  await put('fn_intel_upsert_weather', r.weather)
  await put('fn_intel_upsert_airports', r.airports)
  await put('fn_intel_upsert_maritime', r.maritime)
  return { inserted, updated }
}

export async function runDueJobs(
  db: Db,
  env: Record<string, string | undefined>,
  opts: { jobKey?: string; limit?: number; ctx?: Partial<ConnectorCtx> } = {},
): Promise<JobOutcome[]> {
  const { data: jobs, error } = await db.rpc('fn_intel_claim_jobs', {
    p_job_key: opts.jobKey ?? null,
    p_limit: opts.limit ?? 5,
  })
  if (error) throw new Error(`fn_intel_claim_jobs: ${error.message || error}`)
  const out: JobOutcome[] = []
  for (const job of jobs || []) {
    const ctx: ConnectorCtx = { log: dbLogger(db), env, ...opts.ctx }
    try {
      const c = job.connector ? CONNECTORS[job.connector] : undefined
      if (!c) throw new Error(`No connector "${job.connector}" for ${job.provider}`)
      const miss = missingEnv(c, env)
      if (miss.length) throw new Error(`Missing environment variable(s): ${miss.join(', ')}`)
      const r = await c.run(job.endpoint, job.params || {}, ctx)
      const s = await save(db, job.provider, r)
      await db.rpc('fn_intel_finish_job', {
        p_job_id: job.id,
        p_ok: true,
        p_fetched: r.fetched,
        p_inserted: s.inserted,
        p_updated: s.updated,
        p_error: null,
      })
      out.push({ job_key: job.job_key, ok: true, fetched: r.fetched, ...s })
    } catch (e) {
      const msg = redact(String(errorText(e) || e)).slice(0, 1000)
      await db.rpc('fn_intel_finish_job', {
        p_job_id: job.id,
        p_ok: false,
        p_fetched: 0,
        p_inserted: 0,
        p_updated: 0,
        p_error: msg,
      })
      out.push({ job_key: job.job_key, ok: false, fetched: 0, inserted: 0, updated: 0, error: msg })
    }
  }
  return out
}

export async function testProvider(db: Db, env: Record<string, string | undefined>, connectorKey: string) {
  const c = CONNECTORS[connectorKey]
  if (!c) return { ok: false, detail: 'This provider has no connector yet' }
  const miss = missingEnv(c, env)
  if (miss.length) return { ok: false, detail: `Missing environment variable(s): ${miss.join(', ')}` }
  try {
    return await c.test({ log: dbLogger(db), env })
  } catch (e) {
    return { ok: false, detail: redact(String(errorText(e) || e)) }
  }
}

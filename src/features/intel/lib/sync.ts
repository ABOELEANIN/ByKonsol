import { needed } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { intelClaimJobs, intelFinishJob, intelLogCall, intelUpsert, type AdminDb, type IntelUpsert } from '../data/jobs'
/**
 * Sync runner: claims due jobs (public.fn_intel_claim_jobs), runs the provider
 * connector, upserts normalized rows (duplicates merge on record_key) and records
 * the result (public.fn_intel_finish_job, which backs off failed jobs exponentially).
 * Runs on the server only, with the service-role client. Never sees the browser.
 */
import { CONNECTORS, missingEnv } from './connectors'
import { panvaya, searchSailings } from './connectors/panvaya'
import { trackContainer } from './connectors/panvayaTracking'
import { track17, trackParcel } from './connectors/track17'
import { redact, type Logger } from './http'
import type { Connector, ConnectorCtx, SyncResult } from './types'

type Db = AdminDb

type JobOutcome = { job_key: string; ok: boolean; fetched: number; inserted: number; updated: number; error?: string }

const CHUNK = 500

function dbLogger(db: Db): Logger {
  return async l => {
    await intelLogCall(db, {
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

const saved = (data: Awaited<ReturnType<typeof intelUpsert>>['data']) => ({
  inserted: Number(data?.inserted ?? 0),
  updated: Number(data?.updated ?? data?.changed ?? 0),
})

async function save(db: Db, provider: string, r: SyncResult) {
  let inserted = 0,
    updated = 0
  const put = async (fn: IntelUpsert, rows: unknown[] | undefined) => {
    for (let i = 0; rows && i < rows.length; i += CHUNK) {
      const { data, error } = await intelUpsert(db, fn, provider, rows.slice(i, i + CHUNK))
      if (error) throw new Error(`${fn}: ${error.message || error}`)
      const n = saved(data)
      inserted += n.inserted
      updated += n.updated
    }
  }
  await put('fn_intel_upsert_aviation', r.aviation)
  await put('fn_intel_upsert_weather', r.weather)
  await put('fn_intel_upsert_airports', r.airports)
  await put('fn_intel_upsert_maritime', r.maritime)
  return { inserted, updated }
}

function connectorOf(job: Job, env: ConnectorCtx['env']) {
  const c = job.connector ? CONNECTORS[job.connector] : undefined
  if (!c) throw new Error(`No connector "${job.connector}" for ${job.provider}`)
  const miss = missingEnv(c, env)
  if (miss.length) throw new Error(`Missing environment variable(s): ${miss.join(', ')}`)
  return c
}

/** Runs one job and writes down how it went. */
async function runJob(db: Db, job: Job, ctx: ConnectorCtx): Promise<JobOutcome> {
  try {
    const r = await connectorOf(job, ctx.env).run(job.endpoint, job.params || {}, ctx)
    const s = await save(db, job.provider, r)
    needed(
      await intelFinishJob(db, {
        p_job_id: job.id,
        p_ok: true,
        p_fetched: r.fetched,
        p_inserted: s.inserted,
        p_updated: s.updated,
        p_error: null,
      }),
    )
    return { job_key: job.job_key, ok: true, fetched: r.fetched, ...s }
  } catch (e) {
    const error = redact(String(errorText(e) || e)).slice(0, 1000)
    await intelFinishJob(db, {
      p_job_id: job.id,
      p_ok: false,
      p_fetched: 0,
      p_inserted: 0,
      p_updated: 0,
      p_error: error,
    })
    return { job_key: job.job_key, ok: false, fetched: 0, inserted: 0, updated: 0, error }
  }
}

type Job = NonNullable<Awaited<ReturnType<typeof intelClaimJobs>>['data']>[number]
export async function runDueJobs(
  db: Db,
  env: Record<string, string | undefined>,
  opts: { jobKey?: string; limit?: number; ctx?: Partial<ConnectorCtx> } = {},
): Promise<JobOutcome[]> {
  const { data: jobs, error } = await intelClaimJobs(db, {
    p_job_key: opts.jobKey ?? null,
    p_limit: opts.limit ?? 5,
  })
  if (error) throw new Error(`fn_intel_claim_jobs: ${error.message || error}`)
  const out: JobOutcome[] = []
  for (const job of jobs || []) {
    out.push(await runJob(db, job, { log: dbLogger(db), env, ...opts.ctx }))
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

/** An answer of an outside service, or why there is none. Can cost money: check first who asks. */
async function askService<T>(
  service: Connector,
  db: Db,
  env: Record<string, string | undefined>,
  ask: (ctx: ConnectorCtx) => Promise<T>,
): Promise<T | { error: string }> {
  const miss = missingEnv(service, env)
  if (miss.length) return { error: `Missing environment variable(s): ${miss.join(', ')}` }
  try {
    return await ask({ log: dbLogger(db), env })
  } catch (e) {
    return { error: redact(String(errorText(e) || e)) }
  }
}

/** The sailings between two ports. */
export const findSailings = (
  db: Db,
  env: Record<string, string | undefined>,
  ask: Parameters<typeof searchSailings>[0],
) => askService(panvaya, db, env, ctx => searchSailings(ask, ctx))

/** The journey of one container. */
export const findContainer = (
  db: Db,
  env: Record<string, string | undefined>,
  ask: Parameters<typeof trackContainer>[0],
) => askService(panvaya, db, env, ctx => trackContainer(ask, ctx))

/** Status and events of one courier parcel. */
export const findParcel = (db: Db, env: Record<string, string | undefined>, ask: Parameters<typeof trackParcel>[0]) =>
  askService(track17, db, env, ctx => trackParcel(ask, ctx))

// Database functions for the aviation / maritime / weather data jobs (server side, admin client).
// lib/ calls these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/infra/supabase/database.types'
import type { RpcArgs } from '@/infra/supabase/types'

export type AdminDb = SupabaseClient<Database>
export type IntelUpsert = Extract<keyof Database['public']['Functions'], `fn_intel_upsert_${string}`>

/** public.fn_intel_log_call: one provider call (status, time, quota). */
export const intelLogCall = (db: AdminDb, args: RpcArgs<'fn_intel_log_call'>) => db.rpc('fn_intel_log_call', args)

/** public.fn_intel_claim_jobs: take the jobs that are due. */
export const intelClaimJobs = (db: AdminDb, args: RpcArgs<'fn_intel_claim_jobs'>) => db.rpc('fn_intel_claim_jobs', args)

/** public.fn_intel_finish_job: record a job's result. */
export const intelFinishJob = (db: AdminDb, args: RpcArgs<'fn_intel_finish_job'>) => db.rpc('fn_intel_finish_job', args)

/** public.fn_intel_upsert_aviation / _weather / _airports / _maritime: save fetched rows. */
export const intelUpsert = (db: AdminDb, fn: IntelUpsert, provider: string, rows: unknown[]) =>
  db.rpc(fn, { p_provider: provider, p_rows: rows as never })

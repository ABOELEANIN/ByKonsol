// Database functions the process flow AI, generation and triggers API routes call (server side, any Supabase client).
// Routes call these instead of .rpc() (docs/adr/0006-data-access.md). Each returns the query unchanged.
import type { AnyDb, RpcArgs } from '@/infra/supabase/types'

/** public.fn_flow_ai_done */
export const flowAiDone = (db: AnyDb, args: RpcArgs<'fn_flow_ai_done'>) => db.rpc('fn_flow_ai_done', args)

/** public.fn_flow_ai_job */
export const flowAiJob = (db: AnyDb, args: RpcArgs<'fn_flow_ai_job'>) => db.rpc('fn_flow_ai_job', args)

/** public.fn_flow_ai_key */
export const flowAiKey = (db: AnyDb) => db.rpc('fn_flow_ai_key')

/** public.fn_flow_ai_pause */
export const flowAiPause = (db: AnyDb, args: RpcArgs<'fn_flow_ai_pause'>) => db.rpc('fn_flow_ai_pause', args)

/** public.fn_flow_ai_status */
export const flowAiStatus = (db: AnyDb) => db.rpc('fn_flow_ai_status')

/** public.fn_flow_ai_tool */
export const flowAiTool = (db: AnyDb, args: RpcArgs<'fn_flow_ai_tool'>) => db.rpc('fn_flow_ai_tool', args)

/** public.fn_flow_snapshot */
export const flowSnapshot = (db: AnyDb, args: RpcArgs<'fn_flow_snapshot'>) => db.rpc('fn_flow_snapshot', args)

/** public.templates: the organization a process belongs to (none: the shared ones of ByKONSOL) */
export async function templateOwner(db: AnyDb, id: string): Promise<string | null> {
  const { data } = await db.from('templates').select('tenant_id').eq('id', id).maybeSingle()
  return data?.tenant_id ?? null
}

type WebhookStart =
  | { ok: true; shipment_id: string; reference: string | null; duplicate: boolean }
  | { ok: false; error: string; reason?: 'ORDER' }

/** public.fn_flow_webhook_start: the run of this key, and whether an earlier signal started it already. */
export async function flowWebhookStart(db: AnyDb, args: RpcArgs<'fn_flow_webhook_start'>) {
  const { data, error } = await db.rpc('fn_flow_webhook_start', args)
  return { data: data as WebhookStart | null, error }
}

// Tables and storage buckets the process flow API routes read and write. A route starts its query
// from one of these instead of .from() / .storage (docs/adr/0006-data-access.md).

/**
 * Shared request layer for every aviation / maritime connector.
 * Retries with exponential backoff, honours Retry-After headers, times out,
 * validates the body and reports each call to a logger (intel.api_usage_logs).
 * Never logs secrets: only provider, endpoint, status, time, quota and error text.
 */

import { SITE } from '@/infra/http/site'

type CallLog = {
  provider: string
  endpoint: string
  status: number
  ms: number
  consumed?: number
  quotaRemaining?: number | null
  error?: string | null
}
export type Logger = (l: CallLog) => Promise<void> | void

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryable: boolean,
  ) {
    super(message)
  }
}

type RequestOpts = {
  provider: string
  endpoint: string
  url: string
  init?: RequestInit
  expect?: 'json' | 'text'
  retries?: number // extra attempts after the first (default 3)
  baseDelayMs?: number // first backoff delay (default 1000)
  maxDelayMs?: number // cap per wait (default 30000)
  timeoutMs?: number // per attempt (default 20000)
  consumed?: number // quota units one call costs (default 1)
  quotaHeader?: string // response header with remaining quota
  retryAfterHeader?: string // extra header with seconds to wait (besides Retry-After)
  log?: Logger
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

const UA = `ByKonsol-Intel/1.0 (+${SITE})`
const defaultSleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

/** 2^attempt backoff with full jitter, capped. */
function backoffMs(attempt: number, base = 1000, cap = 30000, rnd = Math.random) {
  return Math.min(cap, Math.round(base * Math.pow(2, attempt) * (0.5 + rnd() / 2)))
}

type Answer<T> = { data: T; status: number; headers: Headers }
/** An answer that asks to come back later says after how many milliseconds. */
class TryLater extends ApiError {
  constructor(
    message: string,
    status: number,
    readonly waitMs: number | null,
  ) {
    super(message, status, true)
  }
}

const headersOf = (o: RequestOpts) => ({
  'User-Agent': UA,
  Accept: o.expect === 'text' ? 'text/plain,*/*' : 'application/json',
  ...o.init?.headers,
})

/** Asks once, and writes down how it went. */
async function askOnce<T>(o: RequestOpts): Promise<Answer<T>> {
  const started = Date.now()
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 20000)
  const at = `${o.provider}/${o.endpoint}`
  let status = 0
  let quotaRemaining: number | null | undefined
  let error: ApiError | null = null
  try {
    const res = await (o.fetchImpl || fetch)(o.url, {
      ...o.init,
      headers: headersOf(o),
      signal: ctrl.signal,
      cache: 'no-store',
    })
    status = res.status
    quotaRemaining = o.quotaHeader ? numOrNull(res.headers.get(o.quotaHeader)) : null
    const body = await res.text()
    if (!res.ok) throw refusedBy(o, res, body)
    const data = (o.expect === 'text' ? body : jsonOf(body, at, status)) as T
    return { data, status, headers: res.headers }
  } catch (e) {
    error = e instanceof ApiError ? e : noAnswer(e, at)
    throw error
  } finally {
    clearTimeout(timer)
    await safeLog(o, { status, ms: Date.now() - started, quotaRemaining, error: error?.message ?? null })
  }
}

function jsonOf(body: string, at: string, status: number): unknown {
  try {
    return body.length ? JSON.parse(body) : null
  } catch {
    throw new ApiError(`Invalid JSON from ${at}`, status, false)
  }
}

/** The service answered, but not with what was asked. Only some refusals are worth another try. */
function refusedBy(o: RequestOpts, res: Response, body: string) {
  const { status } = res
  const msg = `HTTP ${status} from ${o.provider}/${o.endpoint}: ${body.slice(0, 200)}`
  const again = status === 429 || status === 408 || status >= 500
  return again
    ? new TryLater(msg, status, retryAfterMs(res.headers, o.retryAfterHeader))
    : new ApiError(msg, status, false)
}

/** The network failed or the time was up. */
function noAnswer(e: unknown, at: string) {
  const { name, message } = (e ?? {}) as { name?: string; message?: string }
  const msg = name === 'AbortError' ? `Timeout calling ${at}` : `Network error calling ${at}: ${message || e}`
  return new TryLater(msg, 0, null)
}

/** How long to wait: as long as the service said, or longer after each try. */
const waitAfter = (e: TryLater, attempt: number, o: RequestOpts, longest: number) =>
  e.waitMs ?? backoffMs(attempt, o.baseDelayMs ?? 1000, longest)

/** Asks an outside service, and asks again after a while when it is busy or does not answer. */
export async function request<T = unknown>(o: RequestOpts): Promise<Answer<T>> {
  const sleep = o.sleep || defaultSleep
  const retries = o.retries ?? 3
  const longest = o.maxDelayMs ?? 30000
  for (let attempt = 0; ; attempt++) {
    try {
      return await askOnce<T>(o)
    } catch (e) {
      if (!(e instanceof TryLater) || attempt >= retries) throw e
      const wait = waitAfter(e, attempt, o, longest)
      if (wait > longest) throw new ApiError(`${e.message} (retry after ${Math.round(wait / 1000)} s)`, e.status, false) // stop; the job backs off
      await sleep(wait)
    }
  }
}

function numOrNull(v: string | null) {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function retryAfterMs(h: Headers, extra?: string): number | null {
  const s = (extra && h.get(extra)) || h.get('Retry-After')
  if (!s) return null
  const n = Number(s)
  if (Number.isFinite(n)) return Math.max(0, n * 1000)
  const t = Date.parse(s)
  return Number.isFinite(t) ? Math.max(0, t - Date.now()) : null
}

async function safeLog(o: RequestOpts, p: Omit<CallLog, 'provider' | 'endpoint'>) {
  if (!o.log) return
  try {
    await o.log({ provider: o.provider, endpoint: o.endpoint, consumed: o.consumed ?? 1, ...p })
  } catch {
    /* logging must never break a sync */
  }
}

/** Mask anything that looks like a secret before it is shown or stored. */
export function redact(s: string) {
  return s
    .replace(/(access_key|api_key|apikey|token|client_secret|key)=([^&\s]+)/gi, '$1=***')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/g, 'Bearer ***')
}

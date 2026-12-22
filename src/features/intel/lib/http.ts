/**
 * Shared request layer for every aviation / maritime connector.
 * Retries with exponential backoff, honours Retry-After headers, times out,
 * validates the body and reports each call to a logger (intel.api_usage_logs).
 * Never logs secrets: only provider, endpoint, status, time, quota and error text.
 */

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

const UA = 'ByKonsol-Intel/1.0 (+https://bykonsol.vercel.app)'
const defaultSleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

/** 2^attempt backoff with full jitter, capped. */
function backoffMs(attempt: number, base = 1000, cap = 30000, rnd = Math.random) {
  return Math.min(cap, Math.round(base * Math.pow(2, attempt) * (0.5 + rnd() / 2)))
}

export async function request<T = unknown>(o: RequestOpts): Promise<{ data: T; status: number; headers: Headers }> {
  const f = o.fetchImpl || fetch
  const sleep = o.sleep || defaultSleep
  const retries = o.retries ?? 3
  let lastErr: ApiError | null = null

  for (let attempt = 0; attempt <= retries; attempt++) {
    const started = Date.now()
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 20000)
    let status = 0
    let headers = new Headers()
    try {
      const res = await f(o.url, {
        ...o.init,
        headers: {
          'User-Agent': UA,
          Accept: o.expect === 'text' ? 'text/plain,*/*' : 'application/json',
          ...(o.init?.headers || {}),
        },
        signal: ctrl.signal,
        cache: 'no-store',
      })
      status = res.status
      headers = res.headers
      const quota = o.quotaHeader ? numOrNull(res.headers.get(o.quotaHeader)) : null
      const body = await res.text()
      const ms = Date.now() - started

      if (res.ok) {
        let data: unknown = body
        if ((o.expect ?? 'json') === 'json') {
          try {
            data = body.length ? JSON.parse(body) : null
          } catch {
            const e = new ApiError(`Invalid JSON from ${o.provider}/${o.endpoint}`, status, false)
            await safeLog(o, { status, ms, quotaRemaining: quota, error: e.message })
            throw e
          }
        }
        await safeLog(o, { status, ms, quotaRemaining: quota, error: null })
        return { data: data as T, status, headers }
      }

      const retryable = status === 429 || status >= 500 || status === 408
      const msg = `HTTP ${status} from ${o.provider}/${o.endpoint}: ${body.slice(0, 200)}`
      await safeLog(o, { status, ms, quotaRemaining: quota, error: msg })
      lastErr = new ApiError(msg, status, retryable)
      if (!retryable || attempt === retries) throw lastErr

      const wait =
        retryAfterMs(res.headers, o.retryAfterHeader) ??
        backoffMs(attempt, o.baseDelayMs ?? 1000, o.maxDelayMs ?? 30000)
      if (wait > (o.maxDelayMs ?? 30000))
        throw new ApiError(msg + ` (retry after ${Math.round(wait / 1000)} s)`, status, false) // stop; the job backs off
      await sleep(wait)
    } catch (e) {
      if (e instanceof ApiError) {
        if (!e.retryable || attempt === retries) throw e
        continue
      }
      // network error or timeout
      const ms = Date.now() - started
      const msg =
        (e as { name?: string } | null)?.name === 'AbortError'
          ? `Timeout calling ${o.provider}/${o.endpoint}`
          : `Network error calling ${o.provider}/${o.endpoint}: ${(e as { message?: string } | null)?.message || e}`
      await safeLog(o, { status: status || 0, ms, error: msg })
      lastErr = new ApiError(msg, 0, true)
      if (attempt === retries) throw lastErr
      await sleep(backoffMs(attempt, o.baseDelayMs ?? 1000, o.maxDelayMs ?? 30000))
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastErr || new ApiError('Request failed', 0, false)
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

// Server-side fetch of a URL that came from user data (ASVS V1/V15, CWE-918 server-side request forgery).
// Only https to a public host name that resolves to public addresses, no credentials in the URL, limited time and size.
import type { IncomingMessage } from 'node:http'
import { request } from 'node:https'
import { publicLookup } from './publicAddress'
import { readLimited } from './readLimited'

function privateHost(host: string) {
  const h = host.toLowerCase()
  return (
    h === 'localhost' ||
    h === 'metadata' ||
    h.startsWith('metadata.') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.startsWith('[') || // IPv6 literal
    /^[0-9.]+$/.test(h) // IPv4 literal
  )
}

export function publicHttpsUrl(raw: string): URL | null {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null
  if (privateHost(u.hostname)) return null
  return u
}

type Call = { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number }

/** One https request. The connection goes only to an address that publicLookup has checked. */
const open = (u: URL, o: Call) =>
  new Promise<IncomingMessage>((resolve, reject) => {
    request(
      u,
      {
        method: o.method || 'GET',
        headers: o.headers,
        agent: false,
        lookup: publicLookup(),
        signal: AbortSignal.timeout(o.timeoutMs ?? 15_000),
      },
      resolve,
    )
      .on('error', reject)
      .end(o.body)
  })

/**
 * Fetches a public https URL with a time and size limit; null on any refusal or failure. Redirects are refused.
 */
export async function fetchPublic(
  raw: string,
  opts: { maxBytes: number; timeoutMs?: number },
): Promise<Uint8Array<ArrayBuffer> | null> {
  const u = publicHttpsUrl(raw)
  if (!u) return null
  try {
    const res = await open(u, { timeoutMs: opts.timeoutMs })
    const ok = res.statusCode! >= 200 && res.statusCode! < 300
    if (!ok || Number(res.headers['content-length'] || 0) > opts.maxBytes) {
      res.destroy()
      return null
    }
    return await readLimited(res, opts.maxBytes)
  } catch {
    return null
  }
}

/** Calls an outside service whose address came from user data; any status is an answer, null when it was not reached. */
export async function callPublic(
  raw: string,
  opts: Call & { maxBytes: number },
): Promise<{ status: number; text: string } | null> {
  const u = publicHttpsUrl(raw)
  if (!u) return null
  try {
    const res = await open(u, opts)
    const bytes = await readLimited(res, opts.maxBytes)
    return { status: res.statusCode!, text: bytes ? new TextDecoder().decode(bytes) : '' }
  } catch {
    return null
  }
}

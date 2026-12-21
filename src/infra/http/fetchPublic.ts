// Server-side fetch of a URL that came from user data (ASVS V1/V15, CWE-918 server-side request forgery).
// Only https to a public host name, no credentials in the URL, limited time and size.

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

/** Fetches a public https URL with a time and size limit; null on any refusal or failure. */
export async function fetchPublic(
  raw: string,
  opts: { maxBytes: number; timeoutMs?: number },
): Promise<ArrayBuffer | null> {
  const u = publicHttpsUrl(raw)
  if (!u) return null
  try {
    const r = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000) })
    if (!r.ok) return null
    if (Number(r.headers.get('content-length') || 0) > opts.maxBytes) return null
    const buf = await r.arrayBuffer()
    return buf.byteLength > opts.maxBytes ? null : buf
  } catch {
    return null
  }
}

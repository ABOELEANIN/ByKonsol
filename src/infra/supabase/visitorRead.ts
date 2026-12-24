import { unstable_cache } from 'next/cache'

/** Every page waits for these answers: rather the built-in ones than a slow page. Two attempts, together 2.5 seconds. */
const FIRST = 1000
const SECOND = 1500

async function ask<T>(query: string): Promise<T[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const read = (patience: number) =>
    fetch(`${url}/rest/v1/${query}`, {
      headers: { apikey: key!, Authorization: `Bearer ${key}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(patience),
    })
  // A connection that was not used for a while may be closed by the other side, or stay silent: asked once more
  const res = await read(FIRST).catch(() => read(SECOND))
  if (!res.ok) throw new Error(`Reading ${query.split('?')[0]} answered ${res.status}`)
  return res.json()
}

/**
 * Reads what every visitor may see (the website's title, uploaded icons), on the server, and keeps the answer for all visitors.
 * An older answer stays in use while a new one is fetched. Null when there is no answer: a failure is not kept.
 */
export async function visitorRead<T>(query: string, seconds: number, tags: string[] = []): Promise<T[] | null> {
  try {
    return await unstable_cache(() => ask<T>(query), ['visitor-read', query], { revalidate: seconds, tags })()
  } catch {
    return null
  }
}

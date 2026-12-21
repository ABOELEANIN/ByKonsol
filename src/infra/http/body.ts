// Reads a JSON request body safely (ASVS V2/V4, docs/security/framework.md ASC-18): refuses bodies that are
// too large or not a JSON object, so a route never parses megabytes it did not expect or works on an array
// or string by mistake. On any problem it returns `fallback`, and the route answers with its own
// "missing fields" error as before.
import { readLimited } from './readLimited'

/** Default size limit: 1 MB. Routes that receive files or long AI text pass a larger one (Vercel's cap is 4.5 MB). */
export const BODY_MAX = 1_000_000
export const BODY_MAX_LARGE = 4_500_000

/** The body as text; null when it is over `max` bytes. Stops reading at the limit, whatever Content-Length says. */
export async function textBody(req: Request, max: number = BODY_MAX): Promise<string | null> {
  if (Number(req.headers.get('content-length') || 0) > max) return null
  const bytes = await readLimited(req.body, max)
  return bytes && new TextDecoder().decode(bytes)
}

export async function jsonBody<F extends Record<string, unknown> | null = Record<string, never>>(
  req: Request,
  opts: { max?: number; fallback?: F } = {},
): Promise<Record<string, any> | F> {
  const fallback = (opts.fallback === undefined ? {} : opts.fallback) as F
  try {
    const text = await textBody(req, opts.max ?? BODY_MAX)
    if (!text) return fallback
    const v = JSON.parse(text)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : fallback
  } catch {
    return fallback
  }
}

// Reads a JSON request body safely (ASVS V2/V4, docs/security/framework.md ASC-18): refuses bodies that are
// too large or not a JSON object, so a route never parses megabytes it did not expect or works on an array
// or string by mistake. On any problem it returns `fallback`, and the route answers with its own
// "missing fields" error as before.

/** Default size limit: 1 MB. Routes that receive files or long AI text pass a larger one (Vercel's cap is 4.5 MB). */
export const BODY_MAX = 1_000_000
export const BODY_MAX_LARGE = 4_500_000

export async function jsonBody<F extends Record<string, unknown> | null = Record<string, never>>(
  req: Request,
  opts: { max?: number; fallback?: F } = {},
): Promise<Record<string, any> | F> {
  const max = opts.max ?? BODY_MAX
  const fallback = (opts.fallback === undefined ? {} : opts.fallback) as F
  const declared = Number(req.headers.get('content-length') || 0)
  if (declared > max) return fallback
  let text: string
  try {
    text = await req.text()
  } catch {
    return fallback
  }
  if (!text || new TextEncoder().encode(text).length > max) return fallback
  try {
    const v = JSON.parse(text)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : fallback
  } catch {
    return fallback
  }
}

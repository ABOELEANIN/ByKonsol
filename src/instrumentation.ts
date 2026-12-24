// Server error log (ASVS V16, ISO/IEC 25010 reliability). Next.js calls onRequestError for every uncaught
// server error; one short row goes to public.app_error_log (Super Admin can read it, kept 30 days).
// No query strings, bodies, cookies or user data are stored: only the path, route and error message.
type ErrorContext = { routerKind: string; routePath: string; routeType: string }

const short = (v: unknown, most: number) => String(v ?? '').slice(0, most)

export async function onRequestError(err: unknown, request: { path: string; method: string }, context: ErrorContext) {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return
  const { message, digest } = (err || {}) as { message?: unknown; digest?: unknown }
  const row = {
    path: short(request.path, 1e4).split('?')[0].slice(0, 300),
    method: short(request.method, 10),
    route: short(context.routePath, 300),
    route_type: short(context.routeType, 20),
    message: short(message ?? err, 500),
    digest: short(digest, 100) || null,
  }
  try {
    await fetch(`${url}/rest/v1/app_error_log`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(row),
      signal: AbortSignal.timeout(3000),
    })
  } catch {
    // Logging must never break the response.
  }
}

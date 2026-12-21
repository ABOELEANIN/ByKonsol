// Server error log (ASVS V16, ISO/IEC 25010 reliability). Next.js calls onRequestError for every uncaught
// server error; one short row goes to public.app_error_log (Super Admin can read it, kept 30 days).
// No query strings, bodies, cookies or user data are stored: only the path, route and error message.
type ErrorContext = { routerKind: string; routePath: string; routeType: string }

export async function onRequestError(err: unknown, request: { path: string; method: string }, context: ErrorContext) {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return
  const e = err as { message?: unknown; digest?: unknown }
  const row = {
    path: String(request.path || '')
      .split('?')[0]
      .slice(0, 300),
    method: String(request.method || '').slice(0, 10),
    route: String(context.routePath || '').slice(0, 300),
    route_type: String(context.routeType || '').slice(0, 20),
    message: String(e?.message ?? err ?? '').slice(0, 500),
    digest: e?.digest ? String(e.digest).slice(0, 100) : null,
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

// Names and numbers for the speed that signed-in people really get (/admin/speed). No person, id, search text or query
// string ever leaves the browser: only the pattern of a page or a server call, and how long it took.

import { APP_ROUTES } from './appRoutes'

export type Sample = { kind: 'page' | 'api'; name: string; metric: string; value: number }

/** What the browser may report: five page measures (web.dev/vitals) and the time of a server call. */
export const METRICS = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB', 'TIME'] as const
/** Most samples in one report; the database refuses the rest. */
export const MAX_SAMPLES = 100

const ROUTES = APP_ROUTES.map(route => ({ route, parts: route.split('/').filter(Boolean) })).sort(
  // a fixed word wins over [id], as in Next.js: /shipments/new before /shipments/[id]
  (a, b) => a.route.split('[').length - b.route.split('[').length,
)

/**
 * /shipments/5f0c…/quotations -> /shipments/[id]/quotations. Only an address of the app itself can come out (appRoutes.ts):
 * what stands in the place of an id, also a name in plain letters, never does. Everything else is "/other".
 */
export function pagePattern(path: string): string {
  const parts = path.split(/[?#]/)[0].split('/').filter(Boolean)
  const hit = ROUTES.find(
    r => r.parts.length === parts.length && r.parts.every((p, i) => p.startsWith('[') || p === parts[i]),
  )
  // the database takes letters, digits and / _ - [ ] only: /admin/goods&services is stored as /admin/goods-services
  return hit ? hit.route.replace('&', '-') : '/other'
}

/** The name of a server call: "/api/search", or the database function or table behind a Supabase address. Null = not ours. */
export function callName(url: string, appOrigin: string, dbOrigin: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.origin === appOrigin && u.pathname.startsWith('/api/') && u.pathname !== '/api/speed')
    return pagePattern(u.pathname)
  if (u.origin !== dbOrigin) return null
  const db = u.pathname.match(/^\/rest\/v1\/(?:rpc\/)?([a-z0-9_]{1,63})$/)
  if (db) return `db ${db[1]}`
  return u.pathname.startsWith('/storage/') ? 'files' : u.pathname.startsWith('/auth/') ? 'sign-in' : null
}

/** Whole numbers only: milliseconds, and layout shift times 1,000. Null when it cannot be a real measurement. */
export function wholeValue(metric: string, value: number): number | null {
  if (!Number.isFinite(value) || value < 0) return null
  return Math.min(Math.round(metric === 'CLS' ? value * 1000 : value), 600_000)
}

/** 2500 -> "2.50 s", a layout shift of 100 -> "0.10"; the last time range has no upper end: "> 10 s". */
export function speedText(metric: string, value: number): string {
  if (metric === 'CLS') return (value / 1000).toFixed(2)
  return value >= 600_000 ? '> 10 s' : `${(value / 1000).toFixed(2)} s`
}

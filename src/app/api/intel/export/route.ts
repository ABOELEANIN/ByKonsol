import { getMe } from '@/infra/session/me'
import { createClient } from '@/infra/supabase/server'
import { oneOf, readQuery, text } from '@/infra/http/input'
import { intelProviders, intelSearch } from '@/features/intel/api'

export const dynamic = 'force-dynamic'

const KINDS = ['AVIATION', 'MARITIME', 'WEATHER', 'AIRPORT'] as const

function toCsv(rows: Record<string, unknown>[]) {
  const set = new Set<string>()
  for (const r of rows) for (const k of Object.keys(r)) set.add(k)
  const cols = Array.from(set)
  const cell = (v: unknown) => {
    if (v == null) return ''
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
    const safe = typeof v !== 'number' && /^[=+\-@]/.test(s) ? "'" + s : s // no spreadsheet formulas; -12.5 is a number
    return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe
  }
  return [cols.join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n')
}

/** GET /api/intel/export?what=providers|AVIATION|MARITIME|WEATHER|AIRPORT&format=csv|json&q=&since= */
export async function GET(req: Request) {
  const me = await getMe()
  if (!me) return new Response('Not signed in', { status: 401 })
  const asked = readQuery(req, { what: text, format: oneOf('json'), q: text, since: text })
  const what = (asked.what || 'providers').toUpperCase()
  const fmt = asked.format ?? 'csv'
  const q = asked.q.slice(0, 60) || null
  const { since } = asked
  const supabase = await createClient()
  let rows: Record<string, unknown>[] = []
  if (what === 'PROVIDERS') {
    const { data, error } = await intelProviders(supabase, { p_q: q })
    if (error) return new Response(error.message, { status: 400 })
    rows = data || []
  } else if ((KINDS as readonly string[]).includes(what)) {
    const { data, error } = await intelSearch(supabase, {
      p_kind: what,
      p_q: q,
      p_since: since && !isNaN(Date.parse(since)) ? since : null,
      p_limit: 2000,
    })
    if (error) return new Response(error.message, { status: 400 })
    rows = data || []
  } else return new Response('Unknown export', { status: 400 })

  const name = `bykonsol_${what.toLowerCase()}_${new Date().toISOString().slice(0, 10)}.${fmt}`
  const body = fmt === 'json' ? JSON.stringify(rows, null, 2) : toCsv(rows)
  return new Response(body, {
    headers: {
      'Content-Type': fmt === 'json' ? 'application/json' : 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}"`,
    },
  })
}

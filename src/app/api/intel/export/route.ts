import { getMe } from '@/infra/session/me'
import { createClient } from '@/infra/supabase/server'
import { oneOf, readQuery, text } from '@/infra/http/input'
import { csvOf } from '@/shared/lib/csv'
import { intelProviders, intelSearch } from '@/features/intel/api'

export const dynamic = 'force-dynamic'

const KINDS = ['AVIATION', 'MARITIME', 'WEATHER', 'AIRPORT'] as const

// null for something that cannot be exported
async function rowsFor(
  supabase: Awaited<ReturnType<typeof createClient>>,
  what: string,
  q: string | null,
  since: string | null,
) {
  if (what === 'PROVIDERS') return intelProviders(supabase, { p_q: q })
  if (!(KINDS as readonly string[]).includes(what)) return null
  return intelSearch(supabase, { p_kind: what, p_q: q, p_since: since, p_limit: 2000 })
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
  const answer = await rowsFor(supabase, what, q, isNaN(Date.parse(since)) ? null : since)
  if (!answer) return new Response('Unknown export', { status: 400 })
  if (answer.error) return new Response(answer.error.message, { status: 400 })
  const rows: Record<string, unknown>[] = answer.data || []

  const name = `bykonsol_${what.toLowerCase()}_${new Date().toISOString().slice(0, 10)}.${fmt}`
  const [type, body] =
    fmt === 'json' ? ['application/json', JSON.stringify(rows, null, 2)] : ['text/csv; charset=utf-8', csvOf(rows)]
  return new Response(body, {
    headers: {
      'Content-Type': type,
      'Content-Disposition': `attachment; filename="${name}"`,
    },
  })
}

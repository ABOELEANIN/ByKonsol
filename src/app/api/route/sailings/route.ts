import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { refuse } from '@/infra/http/refuse'
import { createAdminClient } from '@/infra/supabase/admin'
import { listOf, numberIn, readBody, text } from '@/infra/http/input'
import { findSailings } from '@/features/intel'
import { serviceOff } from '@/features/intel/gate'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const TRIP = { from: text, to: text, date: text, weeks: numberIn(1, 12), carriers: listOf(text) }

/**
 * POST /api/route/sailings {from, to, date, weeks, carriers}: port-to-port sailings of the ocean carriers, from Panvaya.
 * from / to = UN/LOCODE, date = YYYY-MM-DD (today when left out), carriers = SCAC codes (all when left out).
 * Portal Admins only, until Panvaya allows in writing that customers see the data. Every search costs credits.
 * Refused while PANVAYA or the master switch is OFF in API INTEGRATIONS.
 */
export async function POST(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)
  if (!me.isPlatformAdmin) return refuse('API integrations are for Portal Admins', 403)
  const b = await readBody(req, TRIP)
  const [from, to] = [b.from.toUpperCase(), b.to.toUpperCase()]
  if (![from, to].every(p => /^[A-Z]{2}[A-Z0-9]{3}$/.test(p))) return refuse('Pick a FROM and a TO place', 400)

  const off = await serviceOff('PANVAYA')
  if (off) return off

  const found = await findSailings(createAdminClient(), process.env, {
    from,
    to,
    weeks: Math.round(b.weeks ?? 4),
    date: /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : undefined,
    carriers: b.carriers.map(c => c.toUpperCase()).filter(c => /^[A-Z]{2,4}$/.test(c)),
  })
  return 'error' in found ? refuse(found.error, 502) : NextResponse.json({ ok: true, from, to, ...found })
}

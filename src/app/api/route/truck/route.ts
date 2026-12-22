import { errorText } from '@/shared/lib/format'
import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { createClient } from '@/infra/supabase/server'
import { jsonBody } from '@/infra/http/body'
import { truckRouteLog, truckRoutePoints } from '@/features/my-map/api'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

/**
 * POST /api/route/truck {from, to, weight_t, height_m, length_m, hazmat}
 * from / to = UN/LOCODE (md.unl) or "lat,lon". Calls the Valhalla routing engine (truck costing).
 * Refused while VALHALLA or the master switch is OFF in API INTEGRATIONS.
 * Server URL: env VALHALLA_URL, else the public demo server (testing only).
 */
const num = (v: unknown, d: number, lo: number, hi: number) => {
  const n = Number(v)
  return Number.isFinite(n) && n >= lo && n <= hi ? n : d
}
const clean = (v: unknown) =>
  String(v || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9.,\- ]/g, '')
    .slice(0, 40)

export async function POST(req: Request) {
  const me = await getMe()
  if (!me) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const b = await jsonBody(req)
  const from = clean(b?.from),
    to = clean(b?.to)
  if (!from || !to) return NextResponse.json({ error: 'Pick a FROM and a TO place' }, { status: 400 })
  const supabase = await createClient()
  const { data: pts, error } = await truckRoutePoints(supabase, { p_from: from, p_to: to })
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  if (!pts?.on)
    return NextResponse.json(
      { error: 'Truck routing is switched off. A Portal Admin can switch VALHALLA on in API INTEGRATIONS.' },
      { status: 409 },
    )
  if (!pts?.from?.lat || !pts?.to?.lat)
    return NextResponse.json(
      { error: 'No coordinates for ' + (!pts?.from?.lat ? from : to) + '. Enter lat,lon instead.' },
      { status: 400 },
    )
  const truck = {
    weight: num(b?.weight_t, 40, 1, 100),
    height: num(b?.height_m, 4, 1, 6),
    length: num(b?.length_m, 16.5, 3, 30),
    width: 2.55,
    hazmat: !!b?.hazmat,
  }
  const base = (process.env.VALHALLA_URL || 'https://valhalla1.openstreetmap.de').replace(/\/+$/, '')
  const body = {
    locations: [
      { lat: pts.from.lat, lon: pts.from.lon },
      { lat: pts.to.lat, lon: pts.to.lon },
    ],
    costing: 'truck',
    costing_options: { truck },
    units: 'kilometers',
    directions_type: 'none',
  }
  const t0 = Date.now()
  let status = 0,
    out: Record<string, unknown> | null = null,
    err: string | null = null
  try {
    const ctl = new AbortController()
    const tm = setTimeout(() => ctl.abort(), 20000)
    const r = await fetch(base + '/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'ByKonsol-TruckRoute/1.0' },
      body: JSON.stringify(body),
      signal: ctl.signal,
    })
    clearTimeout(tm)
    status = r.status
    type Answer = {
      error?: string
      trip?: {
        summary?: { length: number; time: number; has_toll?: boolean; has_highway?: boolean; has_ferry?: boolean }
      }
    }
    const j = (await r.json().catch(() => null)) as Answer | null
    if (!r.ok || !j?.trip?.summary) err = j?.error || 'Routing server answered ' + r.status
    else {
      const s = j.trip.summary
      out = {
        km: Math.round(s.length * 10) / 10,
        minutes: Math.round(s.time / 60),
        has_toll: !!s.has_toll,
        has_highway: !!s.has_highway,
        has_ferry: !!s.has_ferry,
        from: pts.from,
        to: pts.to,
        truck,
      }
    }
  } catch (e) {
    err = e instanceof Error && e.name === 'AbortError' ? 'Routing server did not answer in 20 s' : errorText(e)
  }
  await truckRouteLog(supabase, { p_status: status, p_ms: Date.now() - t0, p_error: err }).then(
    () => null,
    () => null,
  )
  if (err) return NextResponse.json({ error: err }, { status: 502 })
  return NextResponse.json(out)
}

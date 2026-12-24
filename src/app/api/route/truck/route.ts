import { errorText } from '@/shared/lib/format'
import { NextResponse } from 'next/server'
import { getMe } from '@/infra/session/me'
import { refuse } from '@/infra/http/refuse'
import { createClient } from '@/infra/supabase/server'
import { flag, numberIn, readBody, text } from '@/infra/http/input'
import { truckRouteLog, truckRoutePoints } from '@/features/my-map/api'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

/**
 * POST /api/route/truck {from, to, weight_t, height_m, length_m, hazmat}
 * from / to = UN/LOCODE (md.unl) or "lat,lon". Calls the Valhalla routing engine (truck costing).
 * Refused while VALHALLA or the master switch is OFF in API INTEGRATIONS.
 * Server URL: env VALHALLA_URL, else the public demo server (testing only).
 */
const TRIP = {
  from: text,
  to: text,
  weight_t: numberIn(1, 100),
  height_m: numberIn(1, 6),
  length_m: numberIn(3, 30),
  hazmat: flag,
}
const clean = (place: string) =>
  place
    .toUpperCase()
    .replace(/[^A-Z0-9.,\- ]/g, '')
    .slice(0, 40)

type Trip = Awaited<ReturnType<typeof readBody<typeof TRIP>>>
type Point = { lat: number; lon: number }
const truckOf = (b: Pick<Trip, 'weight_t' | 'height_m' | 'length_m' | 'hazmat'>) => ({
  weight: b.weight_t ?? 40,
  height: b.height_m ?? 4,
  length: b.length_m ?? 16.5,
  width: 2.55,
  hazmat: !!b.hazmat,
})
/** 0 is a place too: the equator */
const isPlace = (p: Partial<Point> | null | undefined): p is Point => p?.lat != null
type Summary = { length: number; time: number; has_toll?: boolean; has_highway?: boolean; has_ferry?: boolean }
type Answer = { error?: string; trip?: { summary?: Summary } }

const reasonOf = (e: unknown) =>
  e instanceof Error && e.name === 'AbortError' ? 'Routing server did not answer in 20 s' : errorText(e)
const wayOut = (way: Summary) => ({
  km: Math.round(way.length * 10) / 10,
  minutes: Math.round(way.time / 60),
  has_toll: !!way.has_toll,
  has_highway: !!way.has_highway,
  has_ferry: !!way.has_ferry,
})

/** Asks the routing engine, at most 20 seconds. Gives the status of its answer, and the way or why there is none. */
async function askWay(from: Point, to: Point, truck: ReturnType<typeof truckOf>) {
  const base = (process.env.VALHALLA_URL || 'https://valhalla1.openstreetmap.de').replace(/\/+$/, '')
  const body = {
    locations: [
      { lat: from.lat, lon: from.lon },
      { lat: to.lat, lon: to.lon },
    ],
    costing: 'truck',
    costing_options: { truck },
    units: 'kilometers',
    directions_type: 'none',
  }
  const ctl = new AbortController()
  const tm = setTimeout(() => ctl.abort(), 20000)
  try {
    const r = await fetch(base + '/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'ByKonsol-TruckRoute/1.0' },
      body: JSON.stringify(body),
      signal: ctl.signal,
    })
    const j = (await r.json().catch(() => null)) as Answer | null
    const way = r.ok ? j?.trip?.summary : undefined
    return { status: r.status, way, why: way ? null : j?.error || 'Routing server answered ' + r.status }
  } catch (e) {
    return {
      status: 0,
      way: undefined,
      why: reasonOf(e),
    }
  } finally {
    clearTimeout(tm)
  }
}

/** The two places with their coordinates, or the refusal */
async function placesOf(supabase: Awaited<ReturnType<typeof createClient>>, b: Trip) {
  const from = clean(b.from)
  const to = clean(b.to)
  if (!from || !to) return { no: refuse('Pick a FROM and a TO place', 400) }
  const { data: pts, error } = await truckRoutePoints(supabase, { p_from: from, p_to: to })
  if (error) return { no: refuse(error.message, 400) }
  if (!pts?.on)
    return {
      no: refuse(
        'Truck routing is switched off. A Portal Admin can switch VALHALLA on in API & INTEGRATION SETTINGS.',
        409,
      ),
    }
  const { from: start, to: end } = pts
  if (isPlace(start) && isPlace(end)) return { places: { start, end } }
  return { no: refuse(`No coordinates for ${isPlace(start) ? to : from}. Enter lat,lon instead.`, 400) }
}

export async function POST(req: Request) {
  const me = await getMe()
  if (!me) return refuse('Not signed in', 401)
  const b = await readBody(req, TRIP)
  const supabase = await createClient()
  const { places, no } = await placesOf(supabase, b)
  if (no) return no
  const { start, end } = places
  const truck = truckOf(b)
  const t0 = Date.now()
  const { status, way, why } = await askWay(start, end, truck)
  await truckRouteLog(supabase, { p_status: status, p_ms: Date.now() - t0, p_error: why }).then(
    () => null,
    () => null,
  )
  if (!way) return refuse(why || 'Routing server gave no way', 502)
  return NextResponse.json({ ...wayOut(way), from: start, to: end, truck })
}

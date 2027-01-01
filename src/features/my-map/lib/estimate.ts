// My MAP: where a real shipment is now, estimated from its ports and its departure and arrival dates.
// Nothing here is a satellite position: the card of such a shipment says ESTIMATED.
import { isUnderway, type Carrier, type MapData, type Ship } from './mapLib'
import { trucksAmong } from '@/shared/lib/loadTypes'
import { km, type Point } from './seaRoute'
import { vehiclesOf } from './vehiclesOf'

/** Points of a route with the kilometres sailed, flown or driven so far. */
export type Way = [lat: number, lon: number, km: number][]
export type Ways = Record<string, Way>

const H = 3600e3
/** Speed used when no arrival date is known (km/h). */
const SPEED: Record<Ship['mode'], number> = { SEA: 30, AIR: 800, LAND: 50 }
/** An arrival that nobody recorded: the ship waits just before the port instead of showing as arrived. */
const ALMOST = 0.97
const RAD = Math.PI / 180

/** The two ports of a real shipment, or null when one of them has no place on the map. */
export function endsOf(s: Ship): [Point, Point] | null {
  const [a, b, c, d] = s.ends || []
  return a == null || b == null || c == null || d == null
    ? null
    : [
        [a, b],
        [c, d],
      ]
}
/** A truck drives between facilities: two of them can be in the same towns */
export const wayKey = (s: Ship) =>
  [s.mode, s.origin_code, s.dest_code, ...(s.mode === 'LAND' ? (s.ends ?? []) : [])].join('|')

export function measured(pts: Point[]): Way {
  let sum = 0
  return pts.map((p, i) => {
    if (i) sum += km(pts[i - 1], p)
    return [p[0], p[1], sum]
  })
}
/** The shortest way over the round Earth: flights, and trucks while no road is known. */
export function straight(a: Point, b: Point): Way {
  const xyz = ([lat, lon]: Point) => [
    Math.cos(lat * RAD) * Math.cos(lon * RAD),
    Math.cos(lat * RAD) * Math.sin(lon * RAD),
    Math.sin(lat * RAD),
  ]
  const p = xyz(a),
    q = xyz(b),
    n = Math.max(1, Math.ceil(km(a, b) / 200)),
    w = km(a, b) / 6371
  const pts: Point[] = [a]
  for (let i = 1; i < n; i++) {
    const f = Math.sin((1 - i / n) * w) / Math.sin(w),
      g = Math.sin((i / n) * w) / Math.sin(w)
    const [x, y, z] = [0, 1, 2].map(k => p[k] * f + q[k] * g)
    pts.push([Math.atan2(z, Math.hypot(x, y)) / RAD, Math.atan2(y, x) / RAD])
  }
  pts.push(b)
  return measured(pts)
}

/** The place on the way after this share (0 to 1), and the direction of travel in degrees. */
export function along(way: Way, share: number) {
  const want = way[way.length - 1][2] * share
  let i = 1
  while (i < way.length - 1 && way[i][2] < want) i++
  const a = way[i - 1],
    b = way[i]
  let dl = b[1] - a[1]
  if (dl > 180) dl -= 360
  if (dl < -180) dl += 360
  const f = b[2] > a[2] ? Math.min(1, (want - a[2]) / (b[2] - a[2])) : 0
  let lon = a[1] + dl * f
  if (lon > 180) lon -= 360
  if (lon < -180) lon += 360
  const heading = Math.atan2(dl * Math.cos(((a[0] + b[0]) / 2) * RAD), b[0] - a[0]) / RAD
  return { lat: a[0] + (b[0] - a[0]) * f, lon, heading: (heading + 360) % 360 }
}

/** Delivered is delivered, also earlier than planned; a replay of the time before still shows it on its way */
const deliveredBy = (s: Ship, t: number) => s.status === 'DELIVERED' && !(s.status_at && Date.parse(s.status_at) > t)

/** A truck stands at the cross-border customs site until the delivery */
const standsAtBorder = (s: Ship) => !!s.border || (s.status === 'IN_TRANSIT' && !isUnderway(s))

/** Was the shipment waiting, under way or already there at time t? (t is now, or the time of the replay) */
function stateAt(s: Ship, t: number): 'WAITING' | 'MOVING' | 'AS_IS' {
  const dep = s.etd ? Date.parse(s.etd) : NaN
  if (isNaN(dep) || deliveredBy(s, t) || ['BOOKED', 'LOADING', 'EXPORT_CUSTOMS'].includes(s.status)) return 'AS_IS'
  if (dep > t) return 'WAITING'
  if (standsAtBorder(s)) return 'AS_IS'
  return s.status === 'IN_TRANSIT' || (!!s.eta && Date.parse(s.eta) > t) ? 'MOVING' : 'AS_IS'
}

/** Shipments that share a truck but name different ones: the largest carries them all */
const truckOf = (all: Ship[], key: string) =>
  trucksAmong(all.filter(s => s.carrier_key === key).flatMap(vehiclesOf)).at(-1) ?? null

function carrierOf(s: Ship, way: Way, t: number): Carrier {
  const total = way[way.length - 1][2]
  const dep = Date.parse(s.etd!)
  const arr = s.eta ? Date.parse(s.eta) : dep + (total / SPEED[s.mode]) * H
  const share = Math.max(0, Math.min(ALMOST, arr > dep ? (t - dep) / (arr - dep) : ALMOST))
  return {
    key: s.carrier_key!,
    kind: s.carrier_kind || 'VESSEL',
    name: s.carrier_name || s.reference,
    ident: null,
    operator: null,
    ...along(way, share),
    speed_kmh: share < ALMOST ? Math.round((total / (arr - dep)) * H) : 0,
    altitude_m: null,
    nav: null,
    state: 'UNDERWAY',
    leg: 'A',
    progress: share,
    from_code: s.origin_code,
    from: s.origin,
    to_code: s.dest_code,
    to: s.dest,
    eta: new Date(arr).toISOString(),
    position_at: new Date(t).toISOString(),
    route: way,
    trail: null,
    is_sample: false,
    estimated: true,
  }
}

/** Where it waited for its departure. A truck does not wait in a port; its facility is not known here. */
const originOf = (s: Ship, [lat, lon]: Point) =>
  s.mode === 'LAND'
    ? { place_code: null, place: null, place_kind: null, lat: null, lon: null }
    : {
        ...{ place_code: s.origin_code, place: s.origin, lat, lon },
        place_kind: s.mode === 'AIR' ? 'AIRPORT' : 'PORT',
      }

/** Puts the real shipments on the map as they are at time t. A shipment whose way is not worked out yet stays in the list only. */
export function withEstimates(d: MapData, ways: Ways, t: number): MapData {
  if (!d.shipments.some(s => s.ends)) return d
  const carriers: Record<string, Carrier> = {}
  const shipments = d.shipments.map((s): Ship => {
    const ends = endsOf(s)
    if (!ends) return s
    const state = stateAt(s, t)
    if (state === 'AS_IS') return s
    if (state === 'WAITING') return { ...s, status: 'BOOKED', ...originOf(s, ends[0]) }
    const way = ways[wayKey(s)]
    const key = s.carrier_key
    if (!way || !key) return s
    const c = (carriers[key] = carriers[key] || {
      ...carrierOf(s, way, t),
      vessel_type: truckOf(d.shipments, key),
    })
    return { ...s, status: 'IN_TRANSIT', place_code: null, place: null, place_kind: null, lat: c.lat, lon: c.lon }
  })
  return { ...d, shipments, carriers: d.carriers.concat(Object.values(carriers)) }
}

/**
 * Container tracking of Panvaya (POST /track/ocean): the journey, the events and the last known position of one box.
 * Every answer costs credits, also when the same container is asked twice; an error or an unknown container is free.
 */
import { ApiError } from '../http'
import type { ConnectorCtx } from '../types'
import { call, day, num, rec, str } from './panvaya'

type TrackAsk = { container: string; line?: string }
type Place = { name: string | null; code: string | null; country: string | null; timezone: string | null }
type Stop = {
  role: 'ORIGIN' | 'PORT OF LOADING' | 'PORT OF DISCHARGE' | 'DESTINATION'
  place: Place
  /** the time that happened, or else the planned one */
  arrival: string | null
  arrived: boolean
  departure: string | null
  departed: boolean
}
type BoxEvent = {
  /** DCSA code such as LOAD or DISC; null: only the words of the carrier */
  code: string | null
  name: string
  place: Place | null
  time: string | null
  actual: boolean
  mode: string | null
  vessel: string | null
  voyage: string | null
}
type Position = { lat: number; lon: number; estimated: boolean; seen_at: string | null }
export type Tracked = {
  container: string
  line: string | null
  equipment: string | null
  delivered: boolean
  stops: Stop[]
  events: BoxEvent[]
  position: Position | null
  miles_to_go: number | null
}

const list = (v: unknown) => (Array.isArray(v) ? v.map(rec) : [])

/** What the answer calls by a number of its own: places and vessels */
const byId = (v: unknown) => new Map(list(v).map(x => [x.id, x]))
type Named = ReturnType<typeof byId>

function placeOf(places: Named, id: unknown): Place | null {
  const p = places.get(id)
  return p ? { name: str(p.name), code: str(p.locode), country: str(p.country_code), timezone: str(p.timezone) } : null
}

const ROLES = [
  ['ORIGIN', 'origin'],
  ['PORT OF LOADING', 'port_of_lading'],
  ['PORT OF DISCHARGE', 'port_of_discharge'],
  ['DESTINATION', 'destination'],
] as const

/** The stops of the journey. A port that is also the origin or the destination is told once, as the port. */
function stopsOf(journey: Record<string, unknown>, places: Named): Stop[] {
  const [origin, loading, discharge, destination] = ROLES.map(([, key]) => rec(journey[key]).location_id ?? null)
  return ROLES.flatMap(([role, key]) => {
    const s = rec(journey[key])
    const place = placeOf(places, s.location_id)
    if (!place || (role === 'ORIGIN' && origin === loading)) return []
    if (role === 'DESTINATION' && destination === discharge) return []
    const [arrived, departed] = [day(s.actual_arrival_at), day(s.actual_departure_at)]
    return [
      {
        ...{ role, place },
        ...{ arrival: arrived ?? day(s.estimated_arrival_at), arrived: !!arrived },
        ...{ departure: departed ?? day(s.estimated_departure_at), departed: !!departed },
      },
    ]
  })
}

function eventOf(e: Record<string, unknown>, places: Named, transports: Named): BoxEvent {
  const by = rec(transports.get(e.transport_id))
  return {
    code: str(e.event_code),
    name: str(e.event_name) ?? str(e.carrier_event_name) ?? '',
    place: placeOf(places, e.location_id),
    time: day(e.event_time),
    actual: e.actual === true,
    ...{ mode: str(by.mode), vessel: str(by.name), voyage: str(by.voyage_number) },
  }
}

function positionOf(sent: unknown): Position | null {
  const p = rec(sent)
  const [lat, lon] = [num(p.latitude), num(p.longitude)]
  return lat == null || lon == null ? null : { lat, lon, estimated: p.estimated !== false, seen_at: day(p.observed_at) }
}

const when = (e: BoxEvent) => (e.time ? Date.parse(e.time) : Infinity)

function trackedOf(data: Record<string, unknown>, container: string): Tracked {
  const [places, transports] = [byId(data.locations), byId(data.transports)]
  const boxes = list(data.containers)
  const box = boxes.find(b => b.number === container) ?? rec(boxes[0])
  const line = rec(data.shipping_line)
  const kind = rec(box.equipment)
  const route = rec(data.route_data)
  return {
    container,
    line: str(line.name) ?? str(line.scac),
    equipment: str(kind.description) ?? str(kind.iso_code) ?? str(kind.carrier_code),
    delivered: data.status === 'delivered',
    stops: stopsOf(rec(data.journey), places),
    events: list(box.events)
      .map(e => eventOf(e, places, transports))
      .sort((a, b) => when(a) - when(b)),
    position: positionOf(route.current_position),
    miles_to_go: num(rec(route.ais).distance_to_go),
  }
}

/** Refusals that a person can do something about, in plain words. Panvaya charges nothing for them. */
const PLAIN = new Map([
  [402, 'The credits of Panvaya are used up'],
  [404, 'No shipping line knows this container now. Nothing was charged.'],
  [429, 'Panvaya answers 5 questions a minute. Wait a minute and press TRACK again.'],
])

/** The journey of one container, or an error that says why there is none. */
export async function trackContainer(ask: TrackAsk, ctx: ConnectorCtx): Promise<Tracked> {
  const body = JSON.stringify({
    container: ask.container,
    ...(ask.line && { shipping_line_scac: ask.line }),
    include_route_data: true,
  })
  const init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }
  let answer: Record<string, unknown>
  try {
    answer = rec((await call(ctx, 'track_ocean', '/track/ocean', init, 50000)).data)
  } catch (e) {
    const plain = e instanceof ApiError && PLAIN.get(e.status)
    throw plain ? new Error(plain) : e
  }
  // the shipping line can be out of reach while Panvaya itself answers "200 OK"
  const data = rec(answer.data)
  if ([...list(answer.errors), ...list(data.errors)].length || !answer.data)
    throw new Error('The shipping line does not answer now. Nothing was charged. Try again later.')
  return trackedOf(data, ask.container)
}

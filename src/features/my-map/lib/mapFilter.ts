// What My MAP shows of the shipments it has: filters, counts, and the carriers and places they are on.
import { catOf, isUnderway } from './mapLib'
import type { Carrier, MapData, Ship } from './mapLib'
import { EQUIPMENT_CODES, equipmentCodes, loadsAmong } from '@/shared/lib/loadTypes'
import { matches, placeKey } from './map-helpers'
import { wordsFor, type OrderFinds } from './orderSearch'
import { freeDaysEnding, inStorage } from './portDays'

const DAY = 86_400_000

export type MapFilter = {
  dir: string
  /** master category of transport, such as OFR */
  mode: string
  load: string
  /** a type of container or truck, CBM or KGM */
  equipment?: string
  module: string
  partner: string
  lsp: string
  port: string
  /** only what is or was at a port or customs, or misses a document */
  customs: boolean
  q: string
  /** what the search found in the orders of the shipments */
  orders?: OrderFinds
}

type MapPlace = { key: string; name: string; kind: string; lat: number; lon: number; ships: Ship[] }

export const hasMissing = (s: Ship) => !!s.cx?.hold || (s.cx?.docs || []).some(d => d.state === 'MISSING')

function arrivesSoon(s: Ship, now: number) {
  const eta = s.eta ? Date.parse(s.eta) : NaN
  return eta >= now && eta <= now + 7 * DAY && !['ARRIVED', 'AT_CUSTOMS', 'CLEARED', 'DELIVERED'].includes(s.status)
}

const KPI_TESTS: Record<string, (s: Ship, now: number) => boolean> = {
  IN_TRANSIT: s => s.status === 'IN_TRANSIT',
  CUSTOMS: s => s.status === 'AT_CUSTOMS' || s.status === 'EXPORT_CUSTOMS',
  DELAYED: (s, now) => catOf(s, now) === 'DELAYED',
  HOLD: hasMissing,
  ARRIVING: arrivesSoon,
  FREE_DAYS: freeDaysEnding,
  STORAGE: inStorage,
  DELIVERED_WEEK: (s, now) => s.status === 'DELIVERED' && !!s.status_at && now - Date.parse(s.status_at) <= 7 * DAY,
}

/** True when no count was clicked, or when the shipment is one of those counted */
export const inKpi = (s: Ship, kpi: string, now: number) => !KPI_TESTS[kpi] || KPI_TESTS[kpi](s, now)

const same = (wanted: string, ...values: (string | null | undefined)[]) => !wanted || values.includes(wanted)
const AT_BORDER = ['ARRIVED', 'AT_CUSTOMS', 'EXPORT_CUSTOMS', 'CLEARED']

/** The right way, master category and load type */
const travels = (s: Ship, f: MapFilter) => same(f.dir, s.direction) && same(f.mode, s.category) && same(f.load, s.load)
const loadedOn = (s: Ship, f: MapFilter) => same(f.equipment ?? '', ...equipmentCodes(s.equipment))

export const passes = (s: Ship, f: MapFilter) =>
  travels(s, f) &&
  loadedOn(s, f) &&
  same(f.module, s.module) &&
  same(f.partner, s.shipper, s.consignee) &&
  same(f.lsp, s.lsp) &&
  same(f.port, s.origin_code, s.dest_code, s.place_code, s.customs_code) &&
  (!f.customs || AT_BORDER.includes(s.status) || hasMissing(s)) &&
  matches(s, f.q.trim(), wordsFor(s, f.orders))

/** The list beside the map leaves out what is delivered, unless somebody searches or asks for it; then it comes last */
export function listed(ships: Ship[], delivered: boolean) {
  const open = ships.filter(s => s.status !== 'DELIVERED')
  return delivered ? [...open, ...ships.filter(s => s.status === 'DELIVERED')] : open
}

/** The map with the shipments the search found that it does not have: delivered long ago */
export function withDelivered(data: MapData | null, found: Ship[], company: string): MapData | null {
  if (!data || !found.length) return data
  const has = new Set(data.shipments.map(s => s.id))
  const more = found.filter(s => !has.has(s.id) && (!company || s.organization_id === company))
  return more.length ? { ...data, shipments: [...data.shipments, ...more] } : data
}

/** How many shipments each count stands for */
export const kpiCountsOf = (ships: Ship[], now: number) =>
  Object.fromEntries(Object.keys(KPI_TESTS).map(k => [k, ships.filter(s => inKpi(s, k, now)).length]))

export function statusCountsOf(ships: Ship[]) {
  const counts: Record<string, number> = {}
  for (const s of ships) counts[s.status] = (counts[s.status] || 0) + 1
  return counts
}

const sorted = (values: (string | null | undefined)[]) =>
  [...new Set(values.filter(v => !!v) as string[])].sort((a, b) => a.localeCompare(b))

/** Every type of equipment, and whether a shipment on the map has it */
function equipmentAmong(ships: Ship[]) {
  const here = new Set(ships.flatMap(s => equipmentCodes(s.equipment)))
  const others = [...here].filter(code => !EQUIPMENT_CODES.includes(code)).sort()
  return [...EQUIPMENT_CODES, ...others].map(code => ({ code, here: here.has(code) }))
}

/** The choices of the filter panel */
export function choicesOf(ships: Ship[]) {
  const ports: Record<string, string> = {}
  for (const s of ships) {
    if (s.origin_code) ports[s.origin_code] = s.origin || s.origin_code
    if (s.dest_code) ports[s.dest_code] = s.dest || s.dest_code
    if (s.customs_code) ports[s.customs_code] = s.customs || s.customs_code
  }
  return {
    mods: sorted(ships.map(s => s.module)),
    parts: sorted(ships.flatMap(s => [s.shipper, s.consignee])),
    loads: loadsAmong(ships.map(s => s.load)).map((t): [string, string] => [t.code, t.label]),
    equipment: equipmentAmong(ships),
    lsps: sorted(ships.map(s => s.lsp)),
    ports: Object.entries(ports).sort((a, b) => a[1].localeCompare(b[1])),
  }
}

/** One line for each organization, for a director */
export const perOrganization = (organizations: { id: string; name: string }[], ships: Ship[], now: number) =>
  organizations.map(({ id, name }) => {
    const own = ships.filter(s => s.organization_id === id)
    const count = (kpi: string) => own.filter(s => inKpi(s, kpi, now)).length
    return {
      id,
      name,
      n: own.length,
      transit: count('IN_TRANSIT'),
      customs: count('CUSTOMS'),
      delayed: count('DELAYED'),
    }
  })

/** The carriers with one of these shipments on board; while searching also those a shipment waits for */
export function carriersOf(all: Carrier[], ships: Ship[], searching: boolean): { c: Carrier; ships: Ship[] }[] {
  const aboard = new Map<string, Ship[]>()
  const waiting = new Set<string>()
  for (const s of ships) {
    if (!s.carrier_key) continue
    waiting.add(s.carrier_key)
    if (isUnderway(s)) aboard.set(s.carrier_key, [...(aboard.get(s.carrier_key) || []), s])
  }
  return all
    .filter(c => aboard.has(c.key) || (searching && waiting.has(c.key)))
    .map(c => ({ c, ships: aboard.get(c.key) || [] }))
}

/** The places where shipments stand that are not under way */
export function placesOf(ships: Ship[]): MapPlace[] {
  const places = new Map<string, MapPlace>()
  for (const s of ships) {
    if (isUnderway(s) || s.lat == null || s.lon == null) continue
    const key = placeKey(s)
    const at = places.get(key)
    if (at) at.ships.push(s)
    else
      places.set(key, { key, name: s.place || key, kind: s.place_kind || 'SITE', lat: s.lat, lon: s.lon, ships: [s] })
  }
  return [...places.values()]
}

/** What each carrier brings: import, export, local, or both; local goods beside one other kind do not count */
export function flowsOf(ships: Ship[]): Record<string, string> {
  const kinds: Record<string, Set<string>> = {}
  for (const s of ships) if (s.carrier_key) (kinds[s.carrier_key] ||= new Set()).add(s.direction)
  const flow = (all: string[]) => {
    const abroad = all.filter(d => d !== 'LOCAL')
    if (abroad.length > 1) return 'MIXED'
    return abroad[0] || 'LOCAL'
  }
  return Object.fromEntries(Object.entries(kinds).map(([key, k]) => [key, flow([...k])]))
}

/** The shipments the chosen ship, place or shipment stands for */
export function shipsOf(sel: { type: string; id?: string; key?: string }, data: MapData, shown: Ship[]): Ship[] {
  if (sel.type === 'ship') return data.shipments.filter(s => s.id === sel.id)
  if (sel.type === 'carrier') return shown.filter(s => s.carrier_key === sel.key && isUnderway(s))
  return shown.filter(s => !isUnderway(s) && placeKey(s) === sel.key)
}

/** Where shipments are, for the map to zoom to */
export const pointsOf = (ships: Ship[]) =>
  ships.flatMap(s => (s.lat != null && s.lon != null ? [[s.lat, s.lon] as [number, number]] : []))

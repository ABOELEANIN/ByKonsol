// The close-up of one carrier or place with every shipment of the organization on it.
import type { W3CloseUp } from './closeup'
import { CARGO_COLORS, cargoUnits, placeKey, placeKind, type PortDetail } from './map-helpers'
import { boxesOf } from './palletLoads'
import { closeUpKind } from './portWords'
import type { W3Port } from './w3-types'
import { seedOf } from './mapSource'
import { fmtNum } from './mapLib'
import type { Carrier, MapData, Ship } from './mapLib'

export type CloseUpTarget = { type: 'carrier' | 'place'; key: string }
/** A port that was clicked, also when no shipment is there */
export type PortPin = {
  code: string
  unl: string
  kind: string
  name: string
  twin?: string
  pin?: string
  country?: string
}

export function closeUpShips(closeUp: CloseUpTarget | null, data: MapData | null, portCu: PortPin | null): Ship[] {
  if (!closeUp || !data) return []
  const list =
    closeUp.type === 'carrier'
      ? data.shipments.filter(s => s.carrier_key === closeUp.key && s.status === 'IN_TRANSIT')
      : closeUp.key.startsWith('pin:')
        ? data.shipments.filter(
            s =>
              s.status !== 'IN_TRANSIT' &&
              !!s.place_code &&
              !!portCu &&
              (s.place_code === portCu.unl || s.place_code === portCu.code),
          )
        : data.shipments.filter(s => s.status !== 'IN_TRANSIT' && s.lat != null && placeKey(s) === closeUp.key)
  return list.slice().sort((a, b) => a.reference.localeCompare(b.reference))
}

/** Every shipment its own colour */
export const cargoColors = (ships: Ship[]): Record<string, string> =>
  Object.fromEntries(ships.map((s, i) => [s.reference, CARGO_COLORS[i % CARGO_COLORS.length]]))

/** A UN/LOCODE starts with the code of its country */
const countryOf = (code: string | null | undefined) => /^[A-Z]{2}(?=[A-Z0-9]{3}$)/.exec(code || '')?.[0]

/** A facility has no UN/LOCODE: the goods were delivered in the country they went to */
const countryAt = (s: Ship) => countryOf(s.place_code) ?? countryOf(s.dest_code)

/** The other side of a border, in one text: codes of both countries, then the name and code over there */
const twinOf = (nb: W3Port['nb'], here: string | undefined, d2: PortDetail | null | undefined) =>
  nb && ['TWIN', here || '', nb.cc, d2?.name || nb.name || nb.cc, nb.code || ''].join('|')

/** What the close-up needs to know of a port that was clicked */
export function pinOf(p: W3Port, d: PortDetail | null | undefined, d2: PortDetail | null | undefined): PortPin {
  const unl = d?.unl || p.code
  const country = d?.cc || countryOf(unl)
  const name = d?.name || p.name
  return { code: p.code, unl, kind: closeUpKind(p.kind), name, twin: twinOf(p.nb, country, d2), pin: p.kind, country }
}

export function closeUpPlace(closeUp: CloseUpTarget | null, data: MapData | null, portCu: PortPin | null) {
  if (closeUp?.type !== 'place' || !data) return null
  if (closeUp.key.startsWith('pin:'))
    return (
      portCu && { name: portCu.name, kind: portCu.kind, sub: portCu.twin, pin: portCu.pin, country: portCu.country }
    )
  const s = data.shipments.find(x => x.lat != null && placeKey(x) === closeUp.key)
  if (!s) return null
  return {
    name: s.place || closeUp.key,
    kind: placeKind(s.place_kind || 'SITE', s.place || ''),
    sub: undefined,
    pin: undefined,
    country: countryAt(s),
  }
}

function weight(s: Ship) {
  if (s.gross_kg != null) return `${fmtNum(s.gross_kg)} kg`
  return s.packages != null ? `${fmtNum(s.packages)} pkg` : ''
}

/** The number and types of its containers, then its weight */
const labelOf = (s: Ship) =>
  [boxesOf(s.equipment).length && s.equipment?.slice(1, -1), weight(s)].filter(Boolean).join(' · ')

/** The types of its containers; by air how much it is, and the weight that is written on its pallet */
const seaOrAir = (s: Ship) =>
  s.mode === 'AIR'
    ? { bulk: Math.round((s.gross_kg || 0) / 1500), written: s.gross_kg ? weight(s) : undefined }
    : { boxes: boxesOf(s.equipment) }

/** By road: in a container, or poured in without any packages */
function packOf(s: Ship): 'CONTAINER' | 'BULK' | undefined {
  if (s.containers?.length) return 'CONTAINER'
  return s.packages ? undefined : 'BULK'
}

/** At a port or site the pallets of GRP stand together, four on a place */
const unitsAt = (s: Ship, travels: boolean) => (s.load === 'GRP' && !travels ? 2 : cargoUnits(s))

/** What the close-up draws; null when there is nothing to draw */
export function closeUpSpec(
  key: string,
  ships: Ship[],
  carrier: Carrier | null,
  place: ReturnType<typeof closeUpPlace>,
): W3CloseUp | null {
  const colors = cargoColors(ships)
  const cargo = ships.map(s => ({
    ref: s.reference,
    color: colors[s.reference],
    units: unitsAt(s, !!carrier),
    mode: s.mode,
    label: labelOf(s),
    goods: s.goods,
    hs: s.hs_code,
    pack: packOf(s),
    load: s.load,
    ...seaOrAir(s),
  }))
  if (carrier)
    return {
      type: 'carrier',
      key: carrier.key,
      kind: carrier.kind,
      name: carrier.name,
      sub: carrier.operator || undefined,
      vtype: carrier.vessel_type,
      state: carrier.state,
      cargo,
      seed: seedOf(carrier.key),
    }
  return place && { type: 'place', key, ...place, cargo }
}

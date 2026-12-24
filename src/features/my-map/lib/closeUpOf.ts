// The close-up of one carrier or place with every shipment of the organization on it.
import type { W3CloseUp } from './closeup'
import { CARGO_COLORS, cargoUnits, placeKey, placeKind } from './map-helpers'
import { seedOf } from './mapSource'
import { fmtNum } from './mapLib'
import type { Carrier, MapData, Ship } from './mapLib'

export type CloseUpTarget = { type: 'carrier' | 'place'; key: string }
/** A port that was clicked, also when no shipment is there */
export type PortPin = { code: string; unl: string; kind: string; name: string; twin?: string; pin?: string }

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

export function closeUpPlace(closeUp: CloseUpTarget | null, data: MapData | null, portCu: PortPin | null) {
  if (closeUp?.type !== 'place' || !data) return null
  if (closeUp.key.startsWith('pin:'))
    return portCu && { name: portCu.name, kind: portCu.kind, sub: portCu.twin, pin: portCu.pin }
  const s = data.shipments.find(x => x.lat != null && placeKey(x) === closeUp.key)
  if (!s) return null
  return {
    name: s.place || closeUp.key,
    kind: placeKind(s.place_kind || 'SITE', s.place || ''),
    sub: undefined,
    pin: undefined,
  }
}

function weight(s: Ship) {
  if (s.gross_kg != null) return `${fmtNum(s.gross_kg)} kg`
  return s.packages != null ? `${fmtNum(s.packages)} pkg` : ''
}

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
    units: cargoUnits(s),
    mode: s.mode,
    label: weight(s),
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
  return place && { type: 'place', key, kind: place.kind, name: place.name, sub: place.sub, pin: place.pin, cargo }
}

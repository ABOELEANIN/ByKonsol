import type { Carrier, Ship } from '../../lib/mapLib'
import { KIND_COLOR } from '../../lib/mapLib'
import { PLACE_COLOR, type Sel } from '../../lib/map-helpers'
import { isMoving } from '../../lib/shipCard'
import ShipCard from '../ShipCard'
import { CarrierBox } from './CarrierBox'
import { DetailsHead } from './DetailsHead'
import { Grip, panelBox } from './frame'
import { ShipList } from './ShipList'

type Place = { name: string; kind: string } | null

/** The one shipment to show in full: the chosen one, or the only one there */
const oneOf = (sel: Sel, ships: Ship[]) => (sel?.type === 'ship' || ships.length === 1 ? (ships[0] ?? null) : null)
const colorOf = (c: Carrier | null, place: Place) =>
  c ? KIND_COLOR[c.kind] : place ? PLACE_COLOR[place.kind] : '#38BDF8'
const carrierOf = (s: Ship, find: (k: string) => Carrier | null) => (s.carrier_key ? find(s.carrier_key) : null)

/** The panel about what was chosen on the map */
export function Details(p: {
  sel: Sel
  ships: Ship[]
  carrier: Carrier | null
  place: Place
  isAdmin: boolean
  now: number
  findCarrier: (k: string) => Carrier | null
  narrow: boolean
  min: boolean
  onMin: (m: boolean) => void
  onClose: () => void
  onShip: (s: Ship) => void
  onCarrier: (k: string) => void
  onCloseUp?: () => void
}) {
  const { sel, ships, carrier: c, place, isAdmin, now, narrow, min } = p
  const one = oneOf(sel, ships)
  const color = colorOf(c, place)
  const closeUp = sel?.type !== 'ship' || one?.lat != null ? p.onCloseUp : undefined
  return (
    <div style={panelBox(narrow, min)}>
      {narrow && <Grip min={min} onMin={p.onMin} color={color} />}
      <DetailsHead {...{ sel, one, carrier: c, place, color, narrow }} onClose={p.onClose} onCloseUp={closeUp} />
      <div
        style={{ overflowY: 'auto', padding: '10px 14px 14px', flex: 1, display: narrow && min ? 'none' : undefined }}
      >
        {c && <CarrierBox c={c} moving={isMoving(c)} color={color} onCarrier={p.onCarrier} />}
        {!one && ships.length > 0 && <ShipList {...{ ships, now, isAdmin }} onShip={p.onShip} />}
        {one && (
          <ShipCard
            key={one.id}
            s={one}
            carrier={c || carrierOf(one, p.findCarrier)}
            isAdmin={isAdmin}
            now={now}
            onCarrier={p.onCarrier}
          />
        )}
      </div>
    </div>
  )
}

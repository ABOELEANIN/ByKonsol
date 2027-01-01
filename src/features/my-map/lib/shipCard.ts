import { isUnderway, journeySteps, type Carrier, type Ship } from './mapLib'
import { statusLook } from './statuses'

const ARRIVED = ['ARRIVED', 'AT_CUSTOMS', 'CLEARED', 'DELIVERED']

export const hasArrived = (s: Ship) => ARRIVED.includes(s.status)
/** An own status of the Portal Super Admin comes first, with the status of the app below it */
export function statusOf({ status, own, mode }: Pick<Ship, 'status' | 'own'> & { mode?: Ship['mode'] }) {
  const app = statusLook(status, mode)
  return own ? { label: own.name, color: own.color ?? app.color, below: app.label } : { ...app, below: null }
}

/** How much of the journey is done, 0 to 1: the steps, with the part of the sea, air or road leg the carrier made */
export function journeyDone(s: Ship, carrier: Carrier | null): number {
  const steps = journeySteps(s)
  const at = steps.indexOf(s.status)
  if (at < 0) return 0
  const leg = s.status === 'IN_TRANSIT' && carrier?.state === 'UNDERWAY' ? (carrier.progress ?? 0) : 0
  return Math.min(1, (at + leg) / Math.max(1, steps.length - 1))
}

/** A truck at the border, or one whose place is not known */
function truckNote(s: Ship): string {
  if (s.border && s.status === 'IN_TRANSIT')
    return 'The truck is shown at the cross-border customs site of its route. It is not a satellite position.'
  return s.mode === 'LAND' && s.lat == null && !isUnderway(s)
    ? 'The cross-border customs site or facility of this truck is not known, so it is not on the map'
    : ''
}

/** How a real shipment got its place on the map, or what is missing before it can be shown there */
export function placeNote(s: Ship, estimated: boolean): string {
  if (!s.ends) return ''
  if (s.status === 'DELIVERED' && s.lat == null)
    return 'The place of its destination facility is not known, so it is not on the map'
  const truck = truckNote(s)
  if (truck) return truck
  if (s.ends.some(x => x == null)) return 'Add the ports to show this shipment on the map'
  if (!s.etd) return 'Add the departure and arrival dates to see it move on the map'
  return estimated ? 'The position is estimated from the ports and dates. It is not a satellite position.' : ''
}

export const isMoving = (c: Carrier) => c.state === 'UNDERWAY' || c.nav === 'active' || /under way/i.test(c.nav || '')

/** Moving or not, in the word for this kind of carrier */
export function carrierState(c: Carrier, moving: boolean): string {
  if (c.kind === 'FLIGHT') return moving ? 'Airborne' : 'On the ground'
  if (c.kind === 'TRUCK') return moving ? 'On the road' : 'Parked'
  return moving ? 'Under way' : 'In port'
}

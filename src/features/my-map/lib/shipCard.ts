import { journeySteps, STATUS, type Carrier, type Ship } from './mapLib'

const ARRIVED = ['ARRIVED', 'AT_CUSTOMS', 'CLEARED', 'DELIVERED']

export const hasArrived = (s: Ship) => ARRIVED.includes(s.status)
export const statusOf = (s: Ship) => STATUS[s.status] || { label: s.status, color: '#94A3B8' }

/** How much of the journey is done, 0 to 1: the steps, with the part of the sea, air or road leg the carrier made */
export function journeyDone(s: Ship, carrier: Carrier | null): number {
  const steps = journeySteps(s)
  const at = steps.indexOf(s.status)
  if (at < 0) return 0
  const leg = s.status === 'IN_TRANSIT' && carrier?.state === 'UNDERWAY' ? (carrier.progress ?? 0) : 0
  return Math.min(1, (at + leg) / Math.max(1, steps.length - 1))
}

export const isMoving = (c: Carrier) => c.state === 'UNDERWAY' || c.nav === 'active' || /under way/i.test(c.nav || '')

/** Moving or not, in the word for this kind of carrier */
export function carrierState(c: Carrier, moving: boolean): string {
  if (c.kind === 'FLIGHT') return moving ? 'Airborne' : 'On the ground'
  if (c.kind === 'TRUCK') return moving ? 'On the road' : 'Parked'
  return moving ? 'Under way' : 'In port'
}

// The tab 0_ORDERS of SHIPMENTS (docs/adr/0068): approved orders with goods still to ship, by the week of their readiness day.
import { dayText } from '@/shared/lib/when'
import type { OrderKind } from './shipmentOrders'

type GroupKey = 'DELAYED_2' | 'DELAYED_1' | 'READY' | 'READY_NEXT' | 'NOT_READY'
export type ToShipLine = {
  id: string
  line_no: number
  item_code: string
  description: string | null
  names: Record<string, string> | null
  uom: string
  ordered: number
  /** On a shipping request or a shipment already */
  shipped: number
  left: number
}
export type ToShipOrder = {
  id: string
  kind: OrderKind
  no: string
  date: string
  ready: string | null
  incoterm: string | null
  notes: string | null
  party: string | null
  country: string | null
  module: string
  /** Something of it is on a shipping request or a shipment, the rest is not */
  partly: boolean
  /** Whether this person may enter the readiness day, and start a shipping request */
  edit: boolean
  ship: boolean
  /** Its kind of shipment is switched off for the organization */
  off?: boolean
  lines: ToShipLine[]
}
/** public.fn_orders_to_ship: how many orders each group has, and those of one of them. `week` is the Saturday of this week. */
export type ToShip = { week: string; size: number; groups: Partial<Record<GroupKey, number>>; rows: ToShipOrder[] }
export type ToShipQuery = { module: string; search: string }

/** The five of the owner. `weeks`: how far the week of the group is from this one */
export const GROUPS: { key: GroupKey; label: string; color: string; weeks?: number; about?: string }[] = [
  { key: 'DELAYED_2', label: 'DELAYED 2 WEEKS', color: '#EF4444', about: 'Two weeks or more' },
  { key: 'DELAYED_1', label: 'DELAYED 1 WEEK', color: '#F97316', weeks: -1 },
  { key: 'READY', label: 'READY', color: '#22C55E', weeks: 0 },
  { key: 'READY_NEXT', label: 'READY NEXT WEEK', color: '#129AF1', weeks: 1 },
  { key: 'NOT_READY', label: 'NOT READY', color: '#8A94A6', about: 'Later, or without a readiness day' },
]
export const countOf = (answer: ToShip | null) => GROUPS.reduce((sum, g) => sum + (answer?.groups[g.key] ?? 0), 0)

/** A day of the database, which has no hour and no time zone, as the reader writes it */
export const dayOf = (iso: string, plus = 0) => {
  const at = new Date(`${iso}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() + plus)
  return dayText(at.toISOString())
}
/** Saturday to Thursday of the week that is so many weeks from this one */
export const weekOf = (saturday: string, weeks: number) =>
  `${dayOf(saturday, weeks * 7)} – ${dayOf(saturday, weeks * 7 + 5)}`

/** What a shipping request takes along: the lines of which something is left */
export const leftOf = (o: ToShipOrder) => o.lines.filter(l => l.left > 0).map(l => l.id)

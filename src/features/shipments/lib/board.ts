// The page SHIPMENTS shows one status at a time (docs/adr/0054): which tabs there are, and what stands in one of them.
import { modesOf } from '@/shared/lib/loadTypes'
import { dayText, momentText } from '@/shared/lib/when'
import type { Missing } from './load'

type BoardStep = {
  id: string
  name: string
  status: string
  due: string | null
  /** Whether this person can do it */
  may: boolean
}
export type BoardRow = {
  id: string
  ref: string | null
  equipment: string | null
  module: string
  mot: string | null
  party: string | null
  shipper: string | null
  consignee: string | null
  /** Who bills or is billed for the goods, when it is somebody else than the shipper or consignee (docs/adr/0122) */
  billing?: string[] | null
  /** The country of the vendor or customer, as its two letters */
  country: string | null
  by_party: boolean | null
  request: boolean
  about: string | null
  created: string
  closed: string | null
  due: string | null
  late: boolean
  /** How far the booking of a shipment is; empty for a request and for one that is finished */
  booking: 'NONE' | 'ASKED' | 'ANSWERED' | null
  pol: string | null
  pod: string | null
  /** What a shipping request still needs; empty: it can be loaded */
  missing: Missing
  orders: string[]
  etd: string | null
  atd: string | null
  eta: string | null
  ata: string | null
  done: number
  all: number
  /** The steps that can be worked on now */
  steps: BoardStep[]
}
type OrderLine = {
  id: string
  line_no: number
  item_code: string
  description: string | null
  names: Record<string, string> | null
  hs: string | null
  uom: string
  /** The quantity of the order, and how much of it goes on this request or shipment */
  ordered: number
  qty: number
  kg: number | null
  m3: number | null
}
/** public.fn_shipment_order_details: an order with its goods on one shipment, without prices */
export type LineOrder = {
  id: string
  no: string
  date: string
  incoterm: string | null
  notes: string | null
  cancelled: boolean
  lines: OrderLine[]
}
type Count = { key: string; n: number; late: number }
/** public.fn_shipment_board */
export type Board = { tab: string; size: number; tabs: Count[]; rows: BoardRow[] }

/** The tab of the shipments that other organizations share; its rows come from another list */
export const SHARED = 'SHARED'
/** The tab in front: approved orders with goods still to ship (docs/adr/0068); its rows come from another list too */
export const ORDERS = 'ORDERS'
/** The nine of the owner, in the order of the work */
const NINE: [string, string][] = [
  ['TRIGGER', 'TRIGGER'],
  ['PLANNING', 'PLANNING'],
  ['SHIPMENT', 'SHIPMENT'],
  ['JOURNEY', 'JOURNEY'],
  ['ARRIVED', 'Arrived'],
  ['CUSTOMS', 'Customs'],
  ['DELIVERED', 'DELIVERED'],
  ['ON_HOLD', 'ON HOLD'],
  ['CANCELLED', 'CANCELLED'],
]
const KNOWN = new Set(NINE.map(([key]) => key))
export type Tab = Count & { label: string; nr?: number }

/** The orders and the nine tabs with their numbers, then the phases of a process that an organization built itself, then what is shared. */
export function tabsOf(counts: Count[], shared: number, orders: number): Tab[] {
  const toShip = { key: ORDERS, label: 'ORDERS', nr: 0, n: orders, late: 0 }
  const nine = NINE.map(([key, label], i) => ({
    ...{ key, label, nr: i + 1, n: 0, late: 0 },
    ...counts.find(c => c.key === key),
  }))
  const own = counts.filter(c => !KNOWN.has(c.key)).map(c => ({ ...c, label: c.key }))
  const ours = shared ? [{ key: SHARED, label: 'SHARED WITH US', n: shared, late: 0 }] : []
  return [toShip, ...nine, ...own, ...ours]
}

export type BoardQuery = { tab: string; module: string; mot: string; search: string; page: number }
/** The modes of transport that can be chosen beside a flow; without a flow all of them */
export const modesBeside = (module: string) => (module ? modesOf(module) : [...modesOf('FIN'), ...modesOf('LIN')])
/** The mode that stays chosen beside a flow: a truck at home does not fit FIN */
export const modeBeside = (module: string, mot: string) => (modesBeside(module).some(m => m.code === mot) ? mot : '')
export const pagesOf = (board: Board) =>
  Math.max(1, Math.ceil((board.tabs.find(t => t.key === board.tab)?.n ?? 0) / board.size))

/** The two tabs of the shipping requests that are not loaded on a shipment yet */
export const isAsked = (tab: string) => tab === 'TRIGGER' || tab === 'PLANNING'
/** A shipment in a tab of work: neither a request nor finished nor on hold */
export const isMoving = (tab: string) => !isAsked(tab) && !['ON_HOLD', 'DELIVERED', 'CANCELLED'].includes(tab)

const BOOKED = {
  NONE: 'No booking is requested yet.',
  ASKED: 'Waits for the service provider',
  ANSWERED: 'The booking is confirmed',
}
/** What a shipment waits for: its step, or where its journey stands */
export const waitsFor = (r: BoardRow) =>
  r.steps[0]?.name ??
  (r.ata ? 'The goods arrived' : r.atd ? 'The goods left' : r.booking && !r.all ? BOOKED[r.booking] : '—')

const day = (at: string) => dayText(at)
/** At home the arrival at the facility is planned with its hour (docs/adr/0065) */
const arrival = (r: BoardRow, at: string) =>
  r.module === 'LIN' || r.module === 'LOU'
    ? momentText(at, undefined, { dateStyle: 'short', timeStyle: 'short' })
    : day(at)
/** The dates of the way: the real one, else the planned one */
export const datesOf = (r: BoardRow): [label: string, value: string][] => [
  ...(r.atd
    ? [['DEPARTED', day(r.atd)] as [string, string]]
    : r.etd
      ? [['DEPARTURE PLANNED', day(r.etd)] as [string, string]]
      : []),
  ...(r.ata
    ? [['ARRIVED', day(r.ata)] as [string, string]]
    : r.eta
      ? [['ARRIVAL PLANNED', arrival(r, r.eta)] as [string, string]]
      : []),
]

/** The tab that the page starts on: the one asked for; an organization without shipments or orders of its own, such as a service
 *  provider, starts with what is shared with it */
export function startOf(p: { wanted: string; find: string; own: number; shared: number }) {
  if (p.wanted === SHARED) return p.shared ? SHARED : ''
  const guest = !p.wanted && !p.find && !p.own
  return guest && p.shared ? SHARED : p.wanted
}

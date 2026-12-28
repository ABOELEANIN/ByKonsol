// The page SHIPMENTS shows one status at a time (docs/adr/0054): which tabs there are, and what stands in one of them.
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
type Count = { key: string; n: number; late: number }
/** public.fn_shipment_board */
export type Board = { tab: string; size: number; tabs: Count[]; rows: BoardRow[] }

/** The tab of the shipments that other organizations share; its rows come from another list */
export const SHARED = 'SHARED'
const FIRST: [string, string][] = [
  ['REQUEST', 'SHIPPING REQUESTS'],
  ['JOURNEY', 'THE JOURNEY'],
  ['ON_THE_WAY', 'ON THE WAY'],
  ['ARRIVED', 'Arrived'],
]
const LAST: [string, string][] = [
  ['ON_HOLD', 'ON HOLD'],
  ['COMPLETED', 'COMPLETED'],
  ['CANCELLED', 'CANCELLED'],
]
const KNOWN = new Set([...FIRST, ...LAST].map(([key]) => key))

/** The tabs in their order: the steps of every process, then the phases of a process that an organization built itself. */
export function tabsOf(counts: Count[], shared: number): (Count & { label: string })[] {
  const own = counts.filter(c => !KNOWN.has(c.key)).map((c): [string, string] => [c.key, c.key])
  const tabs = [...FIRST, ...own, ...LAST].map(([key, label]) => ({
    ...{ key, label, n: 0, late: 0 },
    ...counts.find(c => c.key === key),
  }))
  return shared ? [...tabs, { key: SHARED, label: 'SHARED WITH US', n: shared, late: 0 }] : tabs
}

export type BoardQuery = { tab: string; module: string; search: string; page: number }
export const pagesOf = (board: Board) =>
  Math.max(1, Math.ceil((board.tabs.find(t => t.key === board.tab)?.n ?? 0) / board.size))

/** A shipment in a tab of work: neither a request nor finished nor on hold */
export const isMoving = (tab: string) => tab !== 'REQUEST' && !LAST.some(([key]) => key === tab)

const BOOKED = {
  NONE: 'No booking is requested yet.',
  ASKED: 'Waits for the service provider',
  ANSWERED: 'The booking is confirmed',
}
/** What a shipment waits for: its step, or where its journey stands */
export const waitsFor = (r: BoardRow) =>
  r.steps[0]?.name ??
  (r.ata ? 'The goods arrived' : r.atd ? 'The goods left' : r.booking && !r.all ? BOOKED[r.booking] : '—')

const day = (at: string) => new Date(at).toLocaleDateString()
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
      ? [['ARRIVAL PLANNED', day(r.eta)] as [string, string]]
      : []),
]

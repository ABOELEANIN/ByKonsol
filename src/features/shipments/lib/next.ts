// STEP 5 of a shipment, by its flow (docs/adr/0073): FIN and FOU go to customs, LIN to the warehouse to unload, LOU to the warehouse
// to load. A FIN is unloaded after its release (docs/adr/0097). From public.fn_shipment_next and public.fn_warehouse_home.
import { fromBox, toBox } from '@/shared/lib/when'
import type { SaidStep } from './journey'

/** Waits for STEP 4, can be worked on, is done, or the goods went on without it */
type State = 'WAIT' | 'OPEN' | 'DONE' | 'MISSED'
export type WarehouseLine = {
  id: string
  order: string
  line: number
  code: string | null
  name: string | null
  uom: string | null
  qty: number
  done: number | null
  damaged: number | null
  /** Why the goods may not be loaded */
  held: string | null
  /** Goods that are kept in stock; services and goods without a code are not */
  stocked?: boolean
  /** Whether the app knows how many units of the goods one unit of the order is */
  counted?: boolean
  /** The lots with which this line came into stock or was loaded */
  got?: GotLot[]
  /** The lots that are there: to load from, or beside a new receipt */
  lots?: StockLot[]
  /** Goods a customer returns: the lots they left from, less what is back already */
  back?: { lot: string; qty: number }[]
}
export type GotLot = { lot: string; qty: number; damaged: number }
export type StockLot = {
  lot: string
  have: number
  /** How much of it may be loaded: nothing while its duty is not settled */
  may: number
  customs: boolean
  day: string
  /** Typed on the custody page, so it may be the same goods */
  by_hand: boolean
  /** Imported for the own use of the organization */
  own_use: boolean
  /** On a return to a vendor: how much of it stands in quarantine and goes first */
  held?: number
}
export type Site = { code: string; name: string | null; customs: boolean }
/** The goods of an unloaded LIN, and of a FIN without Customs, come into stock with their GRN number and lot numbers */
export type Receipt = { waits: boolean; earlier: boolean; may: boolean; sites: Site[]; site: string | null }
export type Warehouse = {
  kind: 'LOAD' | 'UNLOAD'
  state: State
  module: string
  may: boolean
  place: string | null
  expected: string | null
  vessel: string | null
  equipment: string | null
  at: string | null
  by: string | null
  paper: string | null
  note: string | null
  reopened: string | null
  receipt?: Receipt | null
  lines: WarehouseLine[]
}
type Declared = { id: string; no: string | null; status: string; lodged: string | null; released: string | null }
export type AtCustoms = {
  kind: 'CUSTOMS'
  state: State
  module: string
  /** Customs is switched on for the organization and the reader */
  on: boolean
  declarations: Declared[]
  declared?: number
  released?: number
  /** Goods that no declaration holds yet */
  goods_left?: boolean
  /** Only for a FIN: the unloading at the factory or warehouse, after the release */
  unload?: Warehouse
  /** Only without the Customs module: the Logistics team enters what the customs broker says */
  release?: Release
}
export type Release = {
  may: boolean
  folder: string
  at: string | null
  reference?: string
  path?: string | null
  paper?: string | null
  note?: string | null
  by?: string | null
  /** Only for a released export while export support, proofs of origin or QIZ is on (docs/adr/0127) */
  export?: ExportRecord | null
}
/** The released export declaration as Logistics types it, from cst.fn_export_record */
export type ExportRecord = {
  saved: boolean
  no: string | null
  currency: string | null
  rate: number | null
  /** The currency of the declarations of the country */
  base: string
  /** The shipment has its UCRD number, which every export needs */
  ucrd: boolean
  lines: {
    id: string
    code: string | null
    name: string | null
    qty: number
    uom: string | null
    hs: string | null
    value: number | null
  }[]
}
const typed = (v: string | number | null) => String(v ?? '')
export const exportForm = (x: ExportRecord) => ({
  ...{ no: typed(x.no), currency: typed(x.currency), rate: typed(x.rate) },
  lines: Object.fromEntries(x.lines.map(l => [l.id, { hs: typed(l.hs), value: typed(l.value) }])),
})
export type ExportForm = ReturnType<typeof exportForm>
export type Next = Warehouse | AtCustoms
/** The work of the warehouse on a shipment: STEP 5 of an LIN and an LOU, and what follows on the release of a FIN */
export const storeOf = (n: Next): Warehouse => (n.kind === 'CUSTOMS' ? (n.unload as Warehouse) : n)

export type WarehouseRow = Pick<Warehouse, 'kind' | 'module' | 'at' | 'equipment' | 'expected'> & {
  id: string
  ref: string
  state: 'OPEN' | 'DONE' | 'RECEIVE' | 'EARLIER'
  party: string | null
}
export type WarehouseHome = { may: boolean; rows: WarehouseRow[] }
export const HOME_TABS = {
  UNLOAD: 'TO UNLOAD',
  RECEIVE: 'WAITS FOR GRN AND LOT NUMBER',
  LOAD: 'TO LOAD',
  DONE: 'DONE',
  EARLIER: 'UNLOADED EARLIER',
} as const
export type HomeTab = keyof typeof HOME_TABS
export const tabOf = (r: WarehouseRow): HomeTab => (r.state === 'OPEN' ? r.kind : r.state)

export const TITLE: Record<Next['kind'], string> = {
  CUSTOMS: 'STEP 5, CUSTOMS',
  UNLOAD: 'STEP 5, WAREHOUSE: UNLOADING',
  LOAD: 'STEP 5, WAREHOUSE: LOADING',
}
const SAID: Record<Next['kind'], Record<State, string>> = {
  CUSTOMS: {
    WAIT: 'Starts when STEP 4 is finished',
    OPEN: 'The shipment is with the customs team',
    DONE: 'Released by customs',
    MISSED: 'The goods went on without this step',
  },
  UNLOAD: {
    WAIT: 'Starts when STEP 4 is finished',
    OPEN: 'Waits to be unloaded at the warehouse',
    DONE: 'Unloaded at the warehouse',
    MISSED: 'The goods went on without this step',
  },
  LOAD: {
    WAIT: 'Starts when the booking is confirmed',
    OPEN: 'Waits to be loaded at the warehouse',
    DONE: 'Loaded at the warehouse',
    MISSED: 'The goods went on without this step',
  },
}
type Said = Pick<Next, 'kind' | 'state' | 'module'> & Pick<AtCustoms, 'release' | 'declared' | 'released'>
/** Customs gets an export before it goes on board, so before STEP 4 is finished */
export const saidOf = (n: Said) => {
  if (n.module === 'FOU' && n.state === 'WAIT') return 'Starts when the goods are ready to be cleared for export'
  if (n.module === 'FIN' && n.kind === 'UNLOAD' && n.state === 'WAIT')
    return 'Starts when customs has released the goods'
  if (n.state === 'OPEN' && n.released) return `Partly released: ${n.released} of ${n.declared}`
  return n.release && n.state === 'OPEN' ? 'Waits for the release by customs' : SAID[n.kind][n.state]
}

/** The day the step was done, when it is known */
const doneAt = (n: Next) => {
  if (n.kind !== 'CUSTOMS') return n.at
  const days = n.declarations.map(d => d.released ?? '').sort()
  return n.state === 'DONE' ? days.at(-1) || n.release?.at || null : null
}
/** How the list of the steps names it */
export const standOfNext = (n: Next): SaidStep & { name: string } => ({
  name: n.kind === 'CUSTOMS' ? 'CUSTOMS' : 'WAREHOUSE',
  said: saidOf(n),
  at: doneAt(n),
})

export type WarehouseForm = {
  at: string
  paper: string
  note: string
  lines: Record<string, { qty: string; damaged: string; lots?: Record<string, string> }>
}
const plain = (n: number) => String(Math.round(n * 10000) / 10000)
/** The oldest lots first, until the quantity is reached. The person can choose others. */
export const oldestFirst = (lots: StockLot[], qty: number) => {
  let left = qty
  const taken: Record<string, string> = {}
  for (const l of lots) {
    const n = Math.min(l.may, left)
    if (!(n > 0)) continue
    taken[l.lot] = plain(n)
    left -= n
  }
  return taken
}
/** What the chosen lots make together */
export const sumOf = (numbers: string[]) => Number(plain(numbers.reduce((sum, n) => sum + (Number(n) || 0), 0)))
/** How much of the line has to come out of the lots: all of it, or all there is */
export const toName = (l: WarehouseLine, qty: number) =>
  Math.min(
    qty || 0,
    (l.lots ?? []).reduce((sum, x) => sum + x.have, 0),
  )

/** All of it, now, and nothing damaged: the person changes what is different */
export const warehouseForm = (w: Warehouse, now: Date): WarehouseForm => ({
  at: toBox(now),
  paper: w.paper ?? '',
  note: w.note ?? '',
  lines: Object.fromEntries(
    w.lines.map(l => {
      const qty = l.done ?? l.qty
      const lots = w.kind === 'LOAD' && l.lots?.length ? { lots: oldestFirst(l.lots, qty) } : {}
      return [l.id, { qty: String(qty), damaged: String(l.damaged ?? 0), ...lots }]
    }),
  ),
})
/** The moment goes in world time, and beside it the day as this person sees it */
export const warehouseSave = (f: WarehouseForm) => ({
  ...f,
  at: fromBox(f.at),
  day: f.at.slice(0, 10),
  lots: Object.fromEntries(
    Object.entries(f.lines).flatMap(([id, l]) =>
      l.lots
        ? [
            [
              id,
              Object.entries(l.lots)
                .filter(([, qty]) => Number(qty))
                .map(([lot, qty]) => ({ lot, qty })),
            ],
          ]
        : [],
    ),
  ),
})
/** Something is missing, too much or damaged, so the note has to say why */
export const differs = (w: Warehouse, f: WarehouseForm) =>
  w.lines.some(l => Number(f.lines[l.id]?.qty) !== l.qty || Number(f.lines[l.id]?.damaged) > 0)

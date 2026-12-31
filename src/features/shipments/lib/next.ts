// STEP 5 of a shipment, by its flow (docs/adr/0073): FIN and FOU go to customs, LIN to the warehouse to unload, LOU to the warehouse
// to load. From public.fn_shipment_next and public.fn_warehouse_home.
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
}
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
}
export type Next = Warehouse | AtCustoms

export type WarehouseRow = Pick<Warehouse, 'kind' | 'module' | 'at' | 'equipment' | 'expected'> & {
  id: string
  ref: string
  state: 'OPEN' | 'DONE'
  party: string | null
}
export type WarehouseHome = { may: boolean; rows: WarehouseRow[] }
export const HOME_TABS = { UNLOAD: 'TO UNLOAD', LOAD: 'TO LOAD', DONE: 'DONE' } as const
export type HomeTab = keyof typeof HOME_TABS
export const tabOf = (r: WarehouseRow): HomeTab => (r.state === 'DONE' ? 'DONE' : r.kind)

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
/** Customs gets an export before it goes on board, so before STEP 4 is finished */
export const saidOf = (n: Pick<Next, 'kind' | 'state' | 'module'> & { release?: Release }) => {
  if (n.module === 'FOU' && n.state === 'WAIT') return 'Starts when the goods are ready to be cleared for export'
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
  lines: Record<string, { qty: string; damaged: string }>
}
/** All of it, now, and nothing damaged: the person changes what is different */
export const warehouseForm = (w: Warehouse, now: Date): WarehouseForm => ({
  at: toBox(now),
  paper: w.paper ?? '',
  note: w.note ?? '',
  lines: Object.fromEntries(
    w.lines.map(l => [l.id, { qty: String(l.done ?? l.qty), damaged: String(l.damaged ?? 0) }]),
  ),
})
/** The moment goes in world time, and beside it the day as this person sees it */
export const warehouseSave = (f: WarehouseForm) => ({
  ...f,
  at: fromBox(f.at),
  day: f.at.slice(0, 10),
})
/** Something is missing, too much or damaged, so the note has to say why */
export const differs = (w: Warehouse, f: WarehouseForm) =>
  w.lines.some(l => Number(f.lines[l.id]?.qty) !== l.qty || Number(f.lines[l.id]?.damaged) > 0)

// The lines of approved orders, and the goods of a shipment, as the database gives them (docs/adr/0020).
import type { OrderKind } from './shipmentOrders'

export type Show = 'READY' | 'BLOCKED' | 'DONE'
export type Checked = { result: 'CONFIRMED' | 'REFUSED'; evidence: string | null; by: string | null; on: string }
export type Approval = {
  version: number
  origin: 'ERP' | 'RECORDED' | 'DEMO'
  source: string | null
  on: string | null
  by: string | null
  ref: string | null
  checked: Checked | null
}
export type QueueLine = {
  id: string
  order_id: string
  order_no: string
  order_date: string
  line_no: number
  item_code: string | null
  description: string | null
  uom: string
  party: string | null
  party_name: string | null
  incoterm: string | null
  approved: number
  allocated: number
  fulfilled: number
  available: number
  why: string | null
  approval: Approval | null
}
export type Queue = {
  kind: OrderKind
  manager: boolean
  total: number
  counts: Record<Show, number>
  lines: QueueLine[]
}
export type Picked = { line: QueueLine; qty: string }

/** Goods come in under purchase orders and go out under sales orders */
export const kindOf = (module: string): OrderKind => (module.endsWith('OU') ? 'SO' : 'PO')

/** Why nothing of a line may go on a shipment; the codes are those of ops.fn_order_lines and ops.fn_order_holds */
const WHY: Record<string, string> = {
  APPROVAL_NONE: 'The order has no approval yet',
  APPROVAL_WAITING: 'Nobody has checked the approval yet',
  APPROVAL_REFUSED: 'The approval did not pass the check',
  APPROVAL_WITHDRAWN: 'The approval was withdrawn',
  APPROVAL_CLOSED: 'The order is closed',
  APPROVAL_CANCELLED: 'The order is cancelled',
  ORDER_CANCELLED: 'The order is cancelled',
  PARTY: 'The external organization is not approved',
  LINE_HELD: 'The line is held',
  LINE_CLOSED: 'The line is closed',
  LINE_CANCELLED: 'The line is cancelled',
  NO_CLASS: 'The goods have no type in Goods & Services',
  NOT_MATERIAL: 'The goods are not material',
  NOT_FINISHED: 'The goods are not finished goods',
  NOTHING_LEFT: 'All of it is on shipments',
  TOO_MUCH: 'More is on shipments than is approved',
  NO_ORDER: 'The shipment has no approved order',
  NO_GOODS: 'The shipment has no goods of its order',
}
export const whyOf = (code: string) => WHY[code] ?? code

export const ORIGIN: Record<Approval['origin'], string> = {
  ERP: 'Sent by the ERP',
  RECORDED: 'Entered here',
  DEMO: 'Made up for the demo',
}

export const qty = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 4 })
export const goodsName = (l: Named) => [l.item_code, l.description].filter(Boolean).join(' · ')
type Named = { item_code: string | null; description: string | null }
export const lineName = (l: Named & { order_no: string; line_no: number }) =>
  `${l.order_no} / ${l.line_no} · ${goodsName(l)}`

// ---- lines that are taken along to the page NEW SHIPMENT
/** Which lines are chosen, as the address of NEW SHIPMENT carries them */
export const newShipmentPage = (kind: OrderKind, ids: string[]) => `/shipments/new?kind=${kind}&lines=${ids.join(',')}`
const ID = /^[0-9a-f-]{36}$/i
export const linesOf = (value: unknown) =>
  typeof value === 'string' ? [...new Set(value.split(',').filter(x => ID.test(x)))].slice(0, 100) : []

// ---- the goods of one shipment
export const STEPS = ['PICKED', 'PACKED', 'DISPATCHED', 'DELIVERED', 'RETURNED'] as const
export type Step = (typeof STEPS)[number]
export const STEP: Record<Step, string> = {
  PICKED: 'Picked',
  PACKED: 'Packed',
  DISPATCHED: 'Sent',
  DELIVERED: 'Delivered',
  RETURNED: 'Sent back',
}
export type StepRow = {
  id: number
  kind: Step
  qty: number
  on: string
  lot_no: string | null
  reference: string | null
  note: string | null
  under_hold: string | null
  by: string | null
  taken_back: string | null
}
export type GoodsLine = {
  id: string
  line_id: string
  order_no: string
  line_no: number
  item_code: string | null
  description: string | null
  uom: string
  qty: number
  picked: number
  packed: number
  dispatched: number
  delivered: number
  returned: number
  events: StepRow[]
}
export type Hold = { code: string; order_no: string | null; line_no: number | null; detail: string | null }
export type Goods = { kind: OrderKind | null; left: boolean; started: boolean; holds: Hold[]; lines: GoodsLine[] }
export type StepForm = Record<'shipment_line_id' | 'name' | 'kind' | 'qty', string> &
  Record<'happened_on' | 'lot_no' | 'reference' | 'note', string> & { happened: boolean }

/** What can still be written down of a step */
export function openOf(l: GoodsLine, kind: Step): number {
  const before = {
    PICKED: l.qty,
    PACKED: l.picked,
    DISPATCHED: l.packed,
    DELIVERED: l.dispatched,
    RETURNED: l.delivered,
  }
  const now = { PICKED: l.picked, PACKED: l.packed, DISPATCHED: l.dispatched, DELIVERED: l.delivered }
  return before[kind] - (kind === 'RETURNED' ? l.returned : now[kind])
}
/** The next thing that happens with the goods of a line; sending back is never proposed */
export const nextOf = (l: GoodsLine): Step => STEPS.slice(0, 4).find(k => openOf(l, k) > 0) ?? 'RETURNED'
export const stepForm = (l: GoodsLine, day: string): StepForm => ({
  ...{ shipment_line_id: l.id, name: `${lineName(l)} · ${l.uom}`, kind: nextOf(l) },
  ...{ qty: String(openOf(l, nextOf(l))), happened_on: day, lot_no: '', reference: '', note: '', happened: false },
})

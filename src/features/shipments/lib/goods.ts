// The lines of approved orders, and the goods of a shipment, as the database gives them (docs/adr/0020).
import { itemDisplayName } from '@/shared/lib/itemName'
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

// public.fn_shipment_start_choices
/** A vendor or customer with approved goods that are still free */
export type Party = {
  id: string
  name: string | null
  orders: number
  lines: number
  /** The goods cross the customs border (FIN, FOU) or stay on the mainland (LIN, LOU), never both; empty when a country is not known */
  foreign?: boolean | null
  /** The kind of shipment for it is switched off for the organization of the orders */
  off?: boolean
}
export type StartChoices = Record<OrderKind, { may: boolean; parties: Party[] }> & {
  /** The capacities of the own organization for goods that cross the customs border (docs/adr/0083) */
  capacities?: Partial<Record<string, string[]>> | null
  /** The own sites, only when they are not all in the same area (docs/adr/0084) */
  sites?: { id: string; name: string; area: string }[] | null
}
const isAbroad = (module: string) => module === 'FIN' || module === 'FOU'
/** The vendors or customers of one kind of shipment: those abroad or in a zone for FIN and FOU, those on the mainland for LIN and LOU */
export const partiesOf = (choices: StartChoices | null, module: string): Party[] =>
  (choices?.[kindOf(module)].parties ?? []).filter(p => !p.off && (p.foreign ?? isAbroad(module)) === isAbroad(module))
export const MODULES = ['FOU', 'FIN', 'LOU', 'LIN']
/** The kinds of shipment with this vendor or customer, the one that is open first */
export const modulesWith = (choices: StartChoices | null, kind: string, party: string) =>
  [kind, ...MODULES.filter(m => kindOf(m) === kindOf(kind))].filter(m =>
    partiesOf(choices, m).some(p => p.id === party),
  )
/** The capacities to choose from; with one or none there is nothing to choose */
export const capacitiesOf = (choices: StartChoices | null, module: string) => {
  const fit = choices?.capacities?.[module] ?? []
  return fit.length > 1 ? fit : []
}
/** How many lines one shipment takes when it is created */
export const MOST_LINES = 500

/** The lines under their orders, both in the order of the list */
export function ordersOf(lines: QueueLine[]): QueueLine[][] {
  const orders = new Map<string, QueueLine[]>()
  for (const line of lines) orders.set(line.order_id, [...(orders.get(line.order_id) ?? []), line])
  return [...orders.values()]
}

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
  CLASS_NOT_OPENED: 'Machinery, tools and samples need an approved rule for this use and day',
  NO_USE: 'Nobody has said what the machine, tool or sample is meant for',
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
  DEMO: 'Sample data',
}

export const qty = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 4 })
export const goodsName = (l: Named) => [l.item_code, l.description].filter(Boolean).join(' · ')
/** The code and the name of goods, in the language of the reader */
export const itemNameOf = (l: Parameters<typeof itemDisplayName>[0] & { item_code: string }) =>
  goodsName({ item_code: l.item_code, description: itemDisplayName(l) || null })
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
  /** Left under a valid approval: a hold does not touch it */
  gone: number
  /** What the order holds back now; empty when nothing is held */
  held: number | null
  why: string | null
  picked: number
  packed: number
  dispatched: number
  delivered: number
  returned: number
  events: StepRow[]
}
export type Hold = { code: string; order_no: string | null; line_no: number | null; detail: string | null }
export type Goods = {
  kind: OrderKind | null
  left: boolean
  started: boolean
  /** Goods that left while they were held, and nobody has settled it yet */
  incidents: number
  holds: Hold[]
  lines: GoodsLine[]
  /** On a return: the shipment the goods came with (docs/adr/0086) */
  return_of: { id: string; ref: string; why: string } | null
  /** The returns of this shipment */
  returns?: { id: string; ref: string; status: string; why: string }[]
  can_return: boolean
}

// public.fn_movement_incidents
export const OUTCOME = {
  APPROVED_SINCE: 'The order was approved since',
  BROUGHT_BACK: 'The goods were brought back',
  RECORDED_WRONG: 'It was written down wrong',
  FACT: 'It happened, and gives no right to anything',
} as const
export type Outcome = keyof typeof OUTCOME
export type Incident = {
  id: string
  order_no: string
  line_no: number
  item_code: string | null
  uom: string
  qty: number
  at: string
  why: string
  reason: string | null
  evidence: string | null
  reported_by: string | null
  mine: boolean
  outcome: Outcome | null
  outcome_note: string | null
  settled_by: string | null
}
export type SettleForm = { id: string; outcome: string; note: string }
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

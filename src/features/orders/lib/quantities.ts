// The quantities of a purchase order line from the order to the bill, as the database gives them (public.fn_order_progress).
type Confirmation = {
  id: string
  qty: number
  delivery_on: string
  reference: string
  note: string | null
  /** why it counts no more; empty while it does */
  withdrawn: string | null
}
type OnShipment = { id: string; reference: string; status: string; qty: number }
export type ProgressLine = {
  id: string
  line_no: number
  item_code: string
  description: string | null
  uom: string
  ordered: number
  confirmed: number
  next_delivery: string | null
  shipped: number
  to_ship: number
  on_the_way: number
  /** empty when nobody can tell: see shared and unit_unknown */
  received: number | null
  rejected: number | null
  short: number | null
  billed: number | null
  billed_too_much: number | null
  /** another line of the same goods is on the same shipment */
  shared: boolean
  /** nobody has said how the unit of the goods compares with the one of the order */
  unit_unknown: boolean
  confirmations: Confirmation[]
  shipments: OnShipment[]
  /** the sales order lines this material is bought for; the rest of the line is stock */
  made_for: MadeFor[]
}
type MadeFor = {
  so_line_id: string
  order_no: string
  line_no: number
  item_code: string
  qty: number
  /** what exports of that order used already */
  used: number | null
}
/** A sales order line that material can be bought for */
export type SoldChoice = { id: string; order_no: string; line_no: number; item_code: string; qty: number; uom: string }
/** A line of a sales order: each unit is in one place, so all up to COMPLETED BEFORE add up to what was ordered */
export type SoldLine = Pick<ProgressLine, 'id' | 'line_no' | 'item_code' | 'description' | 'uom' | 'shipments'> &
  Record<(typeof PLACES)[number][0], number | null>
export const PLACES = [
  ['ordered', 'ORDERED'],
  ['cancelled', 'CANCELLED'],
  ['open', 'OPEN'],
  ['reserved', 'IN PREPARATION'],
  ['allocated', 'ON SHIPMENTS'],
  ['picked', 'PICKED'],
  ['packed', 'PACKED'],
  ['on_the_way', 'ON THE WAY'],
  ['delivered', 'DELIVERED'],
  ['returned', 'SENT BACK'],
  // of shipments that were completed before steps were written down
  ['done', 'COMPLETED BEFORE'],
  // these two stand beside the others
  ['exported', 'EXPORTED'],
  ['billed', 'BILLED'],
] as const
export type SalesProgress = Pick<Progress, 'order_no' | 'open' | 'shipments'> & { kind: 'SO'; lines: SoldLine[] }
export type Progress = {
  kind?: 'PO'
  order_no: string
  open: boolean
  lines: ProgressLine[]
  sold: SoldChoice[]
  shipments: { id: string; reference: string }[]
}

/** Why a quantity of a line is not known, in words; empty when it is */
export const whyUnknown = (l: Pick<ProgressLine, 'shared' | 'unit_unknown'>) =>
  l.shared
    ? 'Another line of the same goods is on the same shipment, so the received goods cannot be told apart.'
    : l.unit_unknown
      ? 'Nobody has entered how the unit of the goods compares with the unit of this order.'
      : ''

export type ConfirmForm = Record<'line_id' | 'name' | 'qty' | 'delivery_on' | 'reference' | 'note', string>
export type ShipForm = Record<'line_id' | 'name' | 'shipment' | 'qty', string>
const nameOf = (l: ProgressLine) => `${l.line_no} · ${l.item_code} · ${l.uom}`
export const confirmForm = (l: ProgressLine): ConfirmForm => ({
  ...{ line_id: l.id, name: nameOf(l), qty: String(Math.max(0, l.ordered - l.confirmed)) },
  ...{ delivery_on: '', reference: '', note: '' },
})
export const shipForm = (l: ProgressLine): ShipForm => ({
  ...{ line_id: l.id, name: nameOf(l), shipment: '', qty: String(l.to_ship) },
})

export type MadeForRow = { key: number; so_line_id: string; name: string; qty: string }
export type MadeForForm = { line_id: string; name: string; ordered: number; next: number; rows: MadeForRow[] }
export const madeForForm = (l: ProgressLine): MadeForForm => ({
  ...{ line_id: l.id, name: nameOf(l), ordered: l.ordered, next: l.made_for.length },
  rows: l.made_for.map((r, key) => ({
    ...{ key, so_line_id: r.so_line_id, name: `${r.order_no} / ${r.line_no} · ${r.item_code}`, qty: String(r.qty) },
  })),
})
/** What of a line is bought for no order; below zero when more is given away than was ordered */
export const inStock = (ordered: number, rows: { qty: number | string }[]) =>
  Number((ordered - rows.reduce((sum, r) => sum + Number(r.qty), 0)).toFixed(4))

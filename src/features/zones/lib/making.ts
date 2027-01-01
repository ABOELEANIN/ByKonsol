// Production in a zone as the database gives it: orders with their material, where the goods are, and goods without an import line.
import { qty } from './zones'

export type Material = {
  item_code: string
  lot_no: string | null
  uom: string | null
  issued: number
  returned: number
  scrap: number
  loss: number
  byproduct: number
  used: number
}
export type Move = {
  id: number
  kind: string
  item_code: string
  lot_no: string | null
  qty: number
  moved_on: string
  reason: string | null
  reverses_id: number | null
  undone: boolean
  by: string | null
}
export type OutsideMove = Omit<Move, 'lot_no'> & { regime: string; reference: string }
export type Order = {
  id: string
  order_no: string
  regime: string
  item_code: string
  description: string | null
  uom: string
  planned: number
  started_on: string
  status: 'OPEN' | 'FINISHED' | 'CANCELLED'
  produced: number | null
  finished_on: string | null
  note: string | null
  reason: string | null
  recipe_version: number | null
  prepared_by: string | null
  finished_by: string | null
  materials: Material[]
  expected: { item_code: string; qty: number; uom: string }[]
  moves: Move[]
  /** How much was delivered in parts, and the order this one is a part of */
  in_parts: number
  part_of: string | null
}
export type LotPlace = {
  regime: string
  item_code: string
  lot_no: string
  description: string | null
  uom: string | null
  book: number
  in_store: number
  in_work: number
  in_products: number
  waste: number
}
export type Goods = {
  regime: string
  item_code: string
  description: string | null
  uom: string | null
  received: number
  made: number
  byproduct: number
  used: number
  in_work: number
  waste: number
  exported: number
  sold: number
  gone: number
  on_hand: number
}
export type Making = { orders: Order[]; lots: LotPlace[]; goods: Goods[]; outside: OutsideMove[] }

type Row = Pick<Move, 'qty' | 'reverses_id' | 'undone'>
/** Rows that count no more, and rows that took one back */
export const isVoid = (r: Row) => r.undone || r.reverses_id !== null
export const signed = (r: Row) => (r.reverses_id === null ? r.qty : -r.qty)

/** What can happen inside an order */
export const INSIDE = [
  { value: 'ISSUE', label: 'Taken into work' },
  { value: 'RETURN', label: 'Back to the store' },
  { value: 'SCRAP', label: 'Scrap' },
  { value: 'LOSS', label: 'Loss' },
  { value: 'BYPRODUCT', label: 'By-product' },
]
/** What can happen to goods without an import line outside an order */
export const OUTSIDE = [
  { value: 'LOCAL_IN', label: 'Local material came in' },
  { value: 'OUT', label: 'Left the zone' },
]
export const KINDS = [...INSIDE, ...OUTSIDE]

export type OrderForm = Record<'id' | 'order_no' | 'regime' | 'item_code' | 'planned' | 'started_on' | 'note', string>
const NO_ORDER: OrderForm = {
  ...{ id: '', order_no: '', regime: 'FREE_ZONE', item_code: '' },
  ...{ planned: '', started_on: '', note: '' },
}
/** An order as its window shows it; without one, an empty one of today */
export const orderForm = (today: string, o?: Order): OrderForm => {
  const from = { ...NO_ORDER, started_on: today, ...o }
  return Object.fromEntries(
    (Object.keys(NO_ORDER) as (keyof OrderForm)[]).map(key => [key, String(from[key] ?? '')]),
  ) as OrderForm
}

export type OutsideForm = Record<'regime' | 'kind' | 'item_code' | 'qty' | 'moved_on' | 'reference', string>
export const outsideForm = (today: string): OutsideForm => ({
  ...{ regime: 'FREE_ZONE', kind: 'LOCAL_IN', item_code: '', qty: '', moved_on: today, reference: '' },
})

/** One kind of goods in one place; a lot is told apart from goods without an import line */
export type Stock = { item_code: string; lot_no: string | null; left: number; uom: string | null }
export const pickKey = (p: Stock) => `${p.item_code}|${p.lot_no ?? ''}`
export const pickLabel = (p: Stock) =>
  [p.item_code, p.lot_no, `${qty(p.left)} ${p.uom || ''}`.trim()].filter(Boolean).join(' · ')
/** The goods of the choice that was made; empty while nothing is chosen */
export const pickOf = (picks: Stock[], key: string) => {
  const p = picks.find(x => pickKey(x) === key)
  return { item_code: p?.item_code ?? '', lot_no: p?.lot_no ?? '' }
}

/** What a movement can be made with: the store when goods go into work, the work when they come out of it */
export function picksFor(kind: string, o: Order, all: Making): Stock[] {
  if (kind !== 'ISSUE')
    return o.materials
      .filter(m => m.used > 0)
      .map(m => ({ item_code: m.item_code, lot_no: m.lot_no, left: m.used, uom: m.uom }))
  return [
    ...all.lots
      .filter(l => l.regime === o.regime && l.in_store > 0)
      .map(l => ({ item_code: l.item_code, lot_no: l.lot_no, left: l.in_store, uom: l.uom })),
    ...all.goods
      .filter(g => g.regime === o.regime && g.on_hand > 0 && g.item_code !== o.item_code)
      .map(g => ({ item_code: g.item_code, lot_no: null, left: g.on_hand, uom: g.uom })),
  ]
}

const exact = (n: number) => Math.round(n * 1e6) / 1e6

type Compared = { item_code: string; uom: string | null; taken: number; expected: number | null }
/** What was taken beside what the bill of material says, for each kind of material. Nothing expected = it is not in the bill. */
export function compared(o: { expected: Order['expected']; materials: Material[] }): Compared[] {
  const rows = new Map<string, Compared>()
  for (const e of o.expected) {
    const row = rows.get(e.item_code)
    rows.set(e.item_code, { item_code: e.item_code, uom: e.uom, taken: 0, expected: (row?.expected ?? 0) + e.qty })
  }
  for (const m of o.materials) {
    const taken = m.issued - m.returned
    if (!taken) continue
    const row = rows.get(m.item_code) ?? { item_code: m.item_code, uom: m.uom, taken: 0, expected: null }
    rows.set(m.item_code, { ...row, taken: exact(row.taken + taken) })
  }
  return [...rows.values()]
}

export const over = (c: Compared) => (c.expected === null ? null : exact(c.taken - c.expected))

/** The material of a part as the plan divides it: of 95 left to make, 19 take a fifth of what is in work */
export const shareOf = (o: Pick<Order, 'planned' | 'in_parts'>, made: number, used: number) => {
  const left = o.planned - o.in_parts
  return left > 0 && made > 0 ? exact(Math.min(1, made / left) * used) : 0
}

/** The start of a component certificate for a finished order: its product and the parts that are in it. The value of a local part is not known here. */
export const certificateOf = (o: Order) => ({
  ...{ regime: o.regime, item_code: o.item_code, quantity: o.produced ?? 0 },
  ...{ made_on: o.finished_on ?? '', production_ref: o.order_no },
  lines: o.materials
    .filter(m => m.used > 0)
    .map(m => ({
      ...{ kind: m.lot_no ? ('FOREIGN' as const) : ('LOCAL' as const), item_code: m.item_code, lot_no: m.lot_no },
      ...{ quantity: m.used, value: null, duty_rate_pct: null, declaration_no: null, line_no: null },
    })),
})

/** The rows of the files of this tab */
export const placesFile = (lots: LotPlace[]) =>
  lots.map(l => ({
    ...{ REGIME: l.regime, CODE: l.item_code, NAME: l.description, LOT: l.lot_no, UNIT: l.uom, BOOK: l.book },
    ...{ 'IN STORE': l.in_store, 'IN WORK': l.in_work, 'IN PRODUCTS': l.in_products, 'SCRAP AND LOSS': l.waste },
  }))
export const goodsFile = (goods: Goods[]) =>
  goods.map(g => ({
    ...{ REGIME: g.regime, CODE: g.item_code, NAME: g.description, UNIT: g.uom, RECEIVED: g.received, MADE: g.made },
    ...{
      'BY-PRODUCT': g.byproduct,
      'IN WORK': g.in_work,
      USED: g.used,
      'SCRAP AND LOSS': g.waste,
      EXPORTED: g.exported,
    },
    ...{ 'SOLD IN THE COUNTRY': g.sold, 'LEFT THE ZONE': g.gone, 'ON HAND': g.on_hand },
  }))

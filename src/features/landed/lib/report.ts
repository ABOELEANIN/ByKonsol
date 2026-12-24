// The report on landed cost: the lots as public.fn_lcm_report gives them, grouped the way a person asks.
type Opt = { value: string; label: string }
export type ReportLot = {
  consignment: string
  item_code: string
  lot_no: string
  received_on: string
  origin: string | null
  destination: string | null
  shipment: string | null
  incoterm: string | null
  supplier: string | null
  kg: number | null
  m3: number | null
  boxes: number | null
  teu: number | null
  goods: number | null
  total: number | null
  duty: number | null
  duty_state: string | null
  /** costs of the goods and of the period, without taxes that come back */
  cost: number
  budget: number | null
  estimate: number | null
  actual: number | null
  accrued: number | null
  kinds: number
}
export type CostReport = { from: string; to: string; currency: string | null; lots: ReportLot[] }
export type GroupBy = 'supplier' | 'origin' | 'destination' | 'incoterm' | 'shipment' | 'consignment' | 'item_code'
export const GROUPS: (Opt & { value: GroupBy })[] = [
  { value: 'supplier', label: 'Supplier' },
  { value: 'origin', label: 'Origin' },
  { value: 'destination', label: 'Destination' },
  { value: 'incoterm', label: 'Incoterm' },
  { value: 'shipment', label: 'Shipment' },
  { value: 'consignment', label: 'Consignment' },
  { value: 'item_code', label: 'Goods' },
]

type Measure = 'goods' | 'total' | 'kg' | 'm3' | 'boxes' | 'teu'
export type Group = Record<Measure, number | null> & {
  name: string | null
  lots: number
  cost: number
  budget: number | null
  /** cost of the lots that have a budget, less that budget */
  over: number | null
  perKg: number | null
  perM3: number | null
  perBox: number | null
  perTeu: number | null
  share: number | null
}
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
/** Nothing while one of the lots is not known: a part of the weight would make the price per kg too high */
const allOf = (lots: ReportLot[], key: Measure) =>
  lots.some(l => l[key] === null) ? null : sum(lots.map(l => Number(l[key])))
const per = (cost: number, by: number | null) => (by ? cost / by : null)

function group(name: string | null, lots: ReportLot[]): Group {
  const cost = sum(lots.map(l => Number(l.cost)))
  const planned = lots.filter(l => l.budget !== null)
  const budget = planned.length ? sum(planned.map(l => Number(l.budget))) : null
  const [kg, m3, boxes, teu, goods] = (['kg', 'm3', 'boxes', 'teu', 'goods'] as const).map(k => allOf(lots, k))
  return {
    ...{ name, lots: lots.length, cost, budget, kg, m3, boxes, teu, goods, total: allOf(lots, 'total') },
    over: budget === null ? null : sum(planned.map(l => Number(l.cost))) - budget,
    ...{ perKg: per(cost, kg), perM3: per(cost, m3), perBox: per(cost, boxes), perTeu: per(cost, teu) },
    share: goods ? (cost / goods) * 100 : null,
  }
}
/** One row for each supplier, origin or whatever was asked, the most expensive first, and one for all */
export function groups(lots: ReportLot[], by: GroupBy) {
  const names = [...new Set(lots.map(l => l[by]))]
  const rows = names.map(name =>
    group(
      name,
      lots.filter(l => l[by] === name),
    ),
  )
  return { rows: rows.sort((a, b) => b.cost - a.cost), all: group(null, lots) }
}

export type Open = { consignment: string; accrued: number; none: boolean; over: number | null }
/** What somebody has to look at: costs without an invoice, goods without any cost, and a budget that is spent */
export const open = (lots: ReportLot[]): Open[] =>
  groups(lots, 'consignment')
    .rows.map(g => {
      const mine = lots.filter(l => l.consignment === g.name)
      const over = g.over !== null && g.over > 0.005 ? g.over : null
      return {
        ...{ consignment: g.name || '', over, none: mine.every(l => l.kinds === 0) },
        accrued: sum(mine.map(l => Number(l.accrued || 0))),
      }
    })
    .filter(o => o.accrued || o.none || o.over !== null)

/** The rows of the file: one lot each */
export const reportFile = (r: CostReport) =>
  r.lots.map(l => ({
    ...{ CONSIGNMENT: l.consignment, SHIPMENT: l.shipment, CODE: l.item_code, LOT: l.lot_no },
    ...{ 'RECEIVED ON': l.received_on, SUPPLIER: l.supplier, ORIGIN: l.origin, DESTINATION: l.destination },
    ...{ INCOTERM: l.incoterm, 'GROSS KG': l.kg, 'CUBIC METRES': l.m3, CONTAINERS: l.boxes, TEU: l.teu },
    ...{ CURRENCY: r.currency, 'VALUE OF THE GOODS': l.goods, 'LOGISTICS COST': l.cost, BUDGET: l.budget },
    ...{ ESTIMATE: l.estimate, 'ACTUAL COST': l.actual, 'OWED, NO INVOICE': l.accrued, DUTY: l.duty },
    ...{ 'DUTY STATE': l.duty_state, 'LANDED COST': l.total },
  }))

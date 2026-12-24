// Landed cost and container days as the database gives them, with the words of their codes.
type Opt = { value: string; label: string }

export type Treatment = 'STOCK' | 'EXPENSE' | 'RECOVERABLE' | 'INCLUDED'
export type Stage = 'ESTIMATE' | 'ACTUAL'
export type Kind = {
  charge_code: string
  name: string
  basis: string
  treatment: Treatment
  volumetric: number | null
  effective_from: string
  effective_to: string | null
  used: boolean
}
export type Consignment = {
  consignment: string
  received_on: string
  lots: number
  goods: number | null
  no_value: boolean
  charges: number
}
export type Shipment = { id: string; reference: string; units: number }
export type Home = {
  on: boolean
  currency: string | null
  types: Kind[]
  consignments: Consignment[]
  shipments: Shipment[]
}
export type Part = {
  charge_code: string
  estimate: number | null
  actual: number | null
  amount: number
  variance: number | null
  treatment: Treatment | null
}
export type Duty = {
  state: 'PAID' | 'SUSPENDED' | 'ESTIMATE' | 'UNKNOWN'
  amount: number | null
  refunded: number
  refund_due: number
  currency: string | null
}
export type LotCost = {
  item_code: string
  lot_no: string
  quantity: number
  uom: string
  received_on: string
  origin_country: string | null
  net_kg: number | null
  goods: number | null
  charges: Part[]
  duty: Duty | null
  /** every cost is an actual one */
  final: boolean
  /** empty while a part is unknown */
  total: number | null
  per_unit: number | null
}
export type Charge = {
  id: number
  charge_code: string
  stage: Stage
  amount: number
  currency: string
  fx_rate: number | null
  charge_date: string
  invoice_ref: string | null
  item_code: string | null
  lot_no: string | null
  note: string | null
  reversed: boolean
  reason: string | null
}
export type CostFile = {
  consignment: string
  currency: string | null
  lots: LotCost[]
  charges: Charge[]
  recalculate: boolean
  shipments: string[]
}
export type Box = {
  unit_id: string
  container_no: string
  size_type: string | null
  own_arrived: string | null
  left_on: string | null
  own_free: number | null
  own_price: number | null
  arrived_on: string | null
  ended_on: string | null
  running: boolean
  days: number | null
  free_days: number | null
  charged_days: number | null
  amount: number | null
  currency: string | null
  source: string | null
}
export type Boxes = {
  shipment: string
  currency: string | null
  units: Box[]
  unknown: number
  totals: { currency: string; amount: number }[]
}

export const BASES: Opt[] = [
  { value: 'VALUE', label: 'Value of the goods' },
  { value: 'QUANTITY', label: 'Quantity' },
  { value: 'GROSS_WEIGHT', label: 'Gross weight' },
  { value: 'NET_WEIGHT', label: 'Net weight' },
  { value: 'VOLUME', label: 'Volume' },
  { value: 'CHARGEABLE_WEIGHT', label: 'Chargeable weight' },
  { value: 'PALLETS', label: 'Pallets' },
]
export const TREATMENTS: Opt[] = [
  { value: 'STOCK', label: 'Part of the cost of the goods' },
  { value: 'EXPENSE', label: 'Cost of the period, not of the goods' },
  { value: 'RECOVERABLE', label: 'Comes back, such as a tax' },
  { value: 'INCLUDED', label: 'Already in the value of the goods' },
]
export const STAGES: Opt[] = [
  { value: 'ESTIMATE', label: 'Estimate' },
  { value: 'ACTUAL', label: 'Actual cost' },
]
export const DUTY: Record<Duty['state'], string> = {
  PAID: 'Paid',
  SUSPENDED: 'Suspended, not a cost',
  ESTIMATE: 'Estimate',
  UNKNOWN: 'Not known',
}
export const labelIn = (list: Opt[], value: string | null) => list.find(x => x.value === value)?.label || value || '—'

export const money = (n?: number | null) =>
  n === null || n === undefined
    ? '—'
    : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const qty = (n?: number | null) =>
  n === null || n === undefined ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 4 })

/** The kinds of cost of a consignment, in one order for every lot */
export const kindsIn = (lots: Pick<LotCost, 'charges'>[]) =>
  [...new Set(lots.flatMap(l => l.charges.map(c => c.charge_code)))].sort()

/** The sum of the lots, or nothing while one of them is unknown */
export const totalOf = (lots: Pick<LotCost, 'total'>[]) =>
  lots.some(l => l.total === null) ? null : lots.reduce((sum, l) => sum + Number(l.total), 0)

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v))

export type KindForm = Record<
  'charge_code' | 'name' | 'basis' | 'treatment' | 'volumetric' | 'effective_from',
  string
> & {
  isNew: boolean
  used: boolean
}
export const kindForm = (k: Partial<Kind>, today: string): KindForm => ({
  ...{ isNew: !k.charge_code, used: !!k.used, charge_code: text(k.charge_code), name: text(k.name) },
  ...{ basis: k.basis || 'VALUE', treatment: k.treatment || 'STOCK', volumetric: text(k.volumetric) },
  effective_from: k.effective_from || `${today.slice(0, 4)}-01-01`,
})

export type ChargeForm = Record<
  'charge_code' | 'stage' | 'amount' | 'currency' | 'fx_rate' | 'charge_date' | 'invoice_ref' | 'lot' | 'note',
  string
>
export const chargeForm = (file: CostFile, today: string): ChargeForm => ({
  ...{ charge_code: '', stage: 'ESTIMATE', amount: '', currency: file.currency || '', fx_rate: '' },
  ...{ charge_date: today, invoice_ref: '', lot: '', note: '' },
})
const SEP = '|'
export const lotKey = (l: Pick<LotCost, 'item_code' | 'lot_no'>) => l.item_code + SEP + l.lot_no
/** A cost of one lot names it; every other one is divided over the consignment */
export const chargePayload = (consignment: string, { lot, ...f }: ChargeForm) => {
  const cut = lot.indexOf(SEP)
  return { ...f, consignment, item_code: cut < 0 ? '' : lot.slice(0, cut), lot_no: cut < 0 ? '' : lot.slice(cut + 1) }
}

export type BoxForm = Record<
  | ('id' | 'container_no' | 'size_type' | 'arrived_on' | 'left_on')
  | ('returned_on' | 'free_days' | 'per_day' | 'currency'),
  string
>
/** Only what was entered for this container: a day or a price of the shipment stays with the shipment */
export const boxForm = (b: Partial<Box>, currency: string | null): BoxForm => ({
  ...{ id: text(b.unit_id), container_no: text(b.container_no), size_type: text(b.size_type) },
  ...{ arrived_on: text(b.own_arrived), left_on: text(b.left_on), returned_on: text(b.ended_on) },
  ...{ free_days: text(b.own_free), per_day: text(b.own_price), currency: text(currency) },
})

/** The rows of the file: one lot each, with its parts beside each other */
export const costRows = (file: CostFile) => {
  const kinds = kindsIn(file.lots)
  return file.lots.map(l => ({
    ...{ CONSIGNMENT: file.consignment, CODE: l.item_code, LOT: l.lot_no, QUANTITY: l.quantity, UNIT: l.uom },
    ...{ ORIGIN: l.origin_country, CURRENCY: file.currency, 'VALUE OF THE GOODS': l.goods },
    ...Object.fromEntries(kinds.map(k => [k, l.charges.find(c => c.charge_code === k)?.amount ?? 0])),
    ...{ 'DUTY STATE': l.duty?.state ?? '', DUTY: l.duty?.amount ?? '', 'DUTY REFUNDED': l.duty?.refunded ?? '' },
    ...{ 'LANDED COST': l.total, 'PER UNIT': l.per_unit, FINAL: l.final ? 'YES' : 'NO' },
  }))
}

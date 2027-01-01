// Landed cost and container days as the database gives them, with the words of their codes.
import type { Category } from '@/shared/lib/transport'

type Opt = { value: string; label: string }

export type Treatment = 'STOCK' | 'EXPENSE' | 'RECOVERABLE' | 'INCLUDED'
/** From the least to the most certain; of each kind of cost the most certain one counts */
export type Stage = 'BUDGET' | 'QUOTE' | 'ESTIMATE' | 'COMMITTED' | 'ACCRUED' | 'ACTUAL'
export type MixPart = { basis: string; pct: string }
export type Kind = {
  charge_code: string
  name: string
  basis: string
  treatment: Treatment
  volumetric: number | null
  mix: { basis: string; pct: number }[] | null
  effective_from: string
  effective_to: string | null
  /** The service of Goods & Services that is bought with it; a tax has none */
  service: string | null
  service_name: string | null
  used: boolean
}
export type Service = { code: string; name: string }
export type Consignment = {
  consignment: string
  received_on: string
  lots: number
  goods: number | null
  no_value: boolean
  charges: number
  /** the master categories of transport of its shipments, such as OFRT */
  categories: string[]
  /** where the goods are discharged, from the import declaration or else the shipment */
  ports: { code: string; name: string | null }[]
}
export type Way = { mode: string; port: string }
/** The consignments that travel this way and are discharged at this port; empty counts as all */
export const onTheWay = (list: Consignment[], { mode, port }: Way) =>
  list.filter(c => (!mode || c.categories.includes(mode)) && (!port || c.ports.some(p => p.code === port)))
export const portName = (p: Consignment['ports'][number]) => (p.name ? `${p.code} · ${p.name}` : p.code)
/** The ports of discharge of these consignments, each once */
export const portsOf = (list: Consignment[]): Opt[] =>
  [...new Map(list.flatMap(c => c.ports).map(p => [p.code, portName(p)]))]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([value, label]) => ({ value, label }))
export type Shipment = { id: string; reference: string; units: number }
export type Contract = { id: string; name: string; currency: string; valid_to: string | null }
/** What a contract charges, and which kind of cost it is */
export type PriceStep = { from: number; price: number }
export type Price = {
  id: string
  contract_id: string
  contract: string
  charge_code: string
  basis: string
  price: number
  minimum: number | null
  port_code: string | null
  port_role: string
  feet: number | null
  free_days: number | null
  currency: string | null
  valid_from: string | null
  valid_to: string | null
  /** Other prices from a quantity on; EACH: every price for its own part, ALL: one price for the whole quantity */
  steps: PriceStep[] | null
  step_way: 'EACH' | 'ALL' | null
  tax_pct: number | null
  /** The modes of transport, the truck or step of weight or volume, the country and the product it is for; empty: all */
  mot_codes: string[] | null
  freight_code: string | null
  country_code: string | null
  product_code: string | null
  /** The last arrival of goods that carry a cost of this price; empty while there are none */
  used: string | null
}
export type Home = {
  on: boolean
  currency: string | null
  /** the master categories of transport of Master Data */
  categories: Category[]
  types: Kind[]
  services: Service[]
  consignments: Consignment[]
  shipments: Shipment[]
  contracts: Contract[]
  prices: Price[]
  /** The trucks and the steps of weight and volume of each mode of transport (ops.freight_type) */
  sizes: { mot: string; code: string; basis: string }[]
}
export type Part = {
  charge_code: string
  estimate: number | null
  actual: number | null
  amount: number
  variance: number | null
  budget: number | null
  stage: Stage
  treatment: Treatment | null
}
export type Duty = {
  state: 'PAID' | 'SUSPENDED' | 'ESTIMATE' | 'UNKNOWN'
  amount: number | null
  refunded: number
  refund_due: number
  currency: string | null
}
export type Missing = 'VALUE' | 'DECLARATION' | 'DUTY' | 'DUTY_ESTIMATE' | 'CURRENCY' | 'COST_ESTIMATE' | 'TREATMENT'
export const MISSING: Record<Missing, string> = {
  VALUE: 'The value of the goods is missing',
  DECLARATION: 'No import declaration',
  DUTY: 'The duty is not known yet',
  DUTY_ESTIMATE: 'The duty is an estimate',
  CURRENCY: 'The duty is in another currency',
  COST_ESTIMATE: 'A cost is an estimate',
  TREATMENT: 'A kind of cost has no treatment',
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
  packing: { packages: number | null; pallets: number | null; order_ref: string | null } | null
  containers: { container_no: string; feet: number; qty: number }[]
  duty: Duty | null
  /** what still has to be known before the cost is final */
  missing?: Missing[]
  /** nothing is missing */
  final: boolean
  /** empty while a part is unknown */
  total: number | null
  per_unit: number | null
}
type ChargeSource = 'DAYS' | 'PRICE' | 'BILL'
export const CHARGE_SOURCE: Record<ChargeSource, string> = {
  DAYS: 'Container days',
  PRICE: 'Price of a contract',
  BILL: 'Bill of a service provider',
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
  /** what it was made of: container days, a price of a contract or a bill beside it */
  source: ChargeSource | null
  /** how many other consignments carry a part of the same invoice */
  also: number
  reversed: boolean
  reason: string | null
}
/** What a price of a contract comes to for this consignment; no amount while something is not known */
export type Offer = {
  price_id: string
  charge_code: string
  contract: string
  basis: string
  price: number
  units: number | null
  amount: number | null
  currency: string | null
  tax_pct?: number | null
  running: boolean
  booked: number | null
  booked_stage: Stage | null
}
export type CostFile = {
  consignment: string
  currency: string | null
  lots: LotCost[]
  /** The declarations and invoices that goods of this consignment came with */
  parts: { of: 'DECLARATION' | 'INVOICE'; id: string; no: string }[]
  charges: Charge[]
  recalculate: boolean
  offers: Offer[]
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
  /** demurrage and detention together */
  charged_days: number | null
  /** demurrage alone: until it left the port; none for an export */
  port_charged: number | null
  amount: number | null
  currency: string | null
  source: string | null
}
export type Boxes = {
  shipment: string
  currency: string | null
  units: Box[]
  unknown: number
  /** the cost that was made of these days, and whether it still is the right one */
  booked: { charge_code: string; stage: Stage; amount: number; consignments: string[]; current: boolean } | null
  totals: { currency: string; amount: number }[]
}

/** The kind of cost and the consignments of these days, as they were booked last */
export const bookedAs = ({ booked }: Pick<Boxes, 'booked'>) => ({
  code: booked?.charge_code || '',
  refs: booked?.consignments || [],
})

export const BASES: Opt[] = [
  { value: 'VALUE', label: 'Value of the goods' },
  { value: 'QUANTITY', label: 'Quantity' },
  { value: 'GROSS_WEIGHT', label: 'Gross weight' },
  { value: 'NET_WEIGHT', label: 'Net weight' },
  { value: 'VOLUME', label: 'Volume' },
  { value: 'CHARGEABLE_WEIGHT', label: 'Chargeable weight' },
  { value: 'PALLETS', label: 'Pallets' },
  { value: 'PACKAGES', label: 'Packages' },
  { value: 'CONTAINER', label: 'Containers' },
  { value: 'TEU', label: 'TEU' },
  { value: 'ORDER', label: 'Purchase orders' },
  { value: 'MIX', label: 'A mix of ways' },
]
/** The ways that can be part of a mix */
export const MIXABLE = BASES.filter(b => b.value !== 'MIX' && b.value !== 'CHARGEABLE_WEIGHT')
/** Which place the port of a price is */
export const PORT_ROLES: Opt[] = [
  { value: 'POF', label: 'Port of filing (POF)' },
  { value: 'POL', label: 'Port of loading (POL)' },
  { value: 'POD', label: 'Port of discharge (POD)' },
]
/** The lengths of containers that a price can be for */
export const FEET: Opt[] = [
  { value: '10', label: '10 ft' },
  { value: '20', label: '20 ft' },
  { value: '30', label: '30 ft' },
  { value: '40', label: '40 ft' },
  { value: '45', label: '45 ft' },
  { value: '53', label: '53 ft' },
]
/** The containers that the cost of packing is divided over */
export const PACKED = FEET.filter(f => ['20', '40', '45'].includes(f.value))
export const TREATMENTS: Opt[] = [
  { value: 'STOCK', label: 'Part of the cost of the goods' },
  { value: 'EXPENSE', label: 'Cost of the period, not of the goods' },
  { value: 'RECOVERABLE', label: 'Comes back, such as a tax' },
  { value: 'INCLUDED', label: 'Already in the value of the goods' },
]
export const STAGES: Opt[] = [
  { value: 'BUDGET', label: 'Budget' },
  { value: 'QUOTE', label: 'Quote' },
  { value: 'ESTIMATE', label: 'Estimate' },
  { value: 'COMMITTED', label: 'Ordered' },
  { value: 'ACCRUED', label: 'Owed, no invoice yet' },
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

/** Instead of a code: the database makes a service with the name of the kind of cost */
const NEW_SERVICE = '+'
export const serviceChoices = (home: Pick<Home, 'services'>) => [
  { value: '', label: 'No service' },
  { value: NEW_SERVICE, label: 'New service with this name' },
  ...home.services.map(s => ({ value: s.code, label: `${s.code} · ${s.name}` })),
]
export type KindForm = Record<
  'charge_code' | 'name' | 'basis' | 'treatment' | 'volumetric' | 'effective_from' | 'service',
  string
> & {
  isNew: boolean
  used: boolean
  mix: MixPart[]
}
export const kindForm = (k: Partial<Kind>, today: string): KindForm => ({
  ...{ isNew: !k.charge_code, used: !!k.used, charge_code: text(k.charge_code), name: text(k.name) },
  ...{ basis: k.basis || 'VALUE', treatment: k.treatment || 'STOCK', volumetric: text(k.volumetric) },
  service: k.charge_code ? text(k.service) : NEW_SERVICE,
  effective_from: k.effective_from || `${today.slice(0, 4)}-01-01`,
  mix: [0, 1, 2].map(i => ({ basis: k.mix?.[i]?.basis || '', pct: text(k.mix?.[i]?.pct) })),
})

export type ChargeForm = Record<
  'charge_code' | 'stage' | 'amount' | 'currency' | 'fx_rate' | 'charge_date' | 'invoice_ref' | 'lot' | 'note',
  string
> & { also: string[] }
export const chargeForm = (file: CostFile, today: string): ChargeForm => ({
  ...{ charge_code: '', stage: 'ESTIMATE', amount: '', currency: file.currency || '', fx_rate: '' },
  ...{ charge_date: today, invoice_ref: '', lot: '', note: '', also: [] },
})
const SEP = '|'
/** A cost of one declaration or one invoice is divided over its goods only */
const PART = /^(DECLARATION|INVOICE)>(.+)$/
export const partKey = (p: CostFile['parts'][number]) => `${p.of}>${p.id}`
export const lotKey = (l: Pick<LotCost, 'item_code' | 'lot_no'>) => l.item_code + SEP + l.lot_no
/** A cost of one lot names it; every other one is divided over the consignment */
export const chargePayload = (consignment: string, { lot, ...f }: ChargeForm) => {
  const part = PART.exec(lot)
  if (part) return { ...f, consignment, of: part[1], of_id: part[2] }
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
    ...{ 'STILL MISSING': (l.missing || []).map(x => MISSING[x]).join('; ') },
  }))
}

export type PackingForm = {
  item_code: string
  lot_no: string
  uom: string
  quantity: number
  packages: string
  pallets: string
  order_ref: string
  containers: { container_no: string; feet: string; qty: string }[]
}
export const packingForm = (l: LotCost): PackingForm => ({
  ...{ item_code: l.item_code, lot_no: l.lot_no, uom: l.uom, quantity: l.quantity },
  ...{ packages: text(l.packing?.packages), pallets: text(l.packing?.pallets) },
  order_ref: text(l.packing?.order_ref),
  containers: l.containers.map(c => ({ container_no: c.container_no, feet: text(c.feet), qty: text(c.qty) })),
})
/** What is still to be put into a container: the next row begins with it */
export const notInside = (f: PackingForm) =>
  Math.max(0, Number((f.quantity - f.containers.reduce((sum, c) => sum + Number(c.qty || 0), 0)).toFixed(6)))

export type PriceForm = Record<
  | ('id' | 'contract_id' | 'charge_code' | 'basis' | 'price')
  | ('minimum' | 'port_code' | 'port_role' | 'feet' | 'free_days' | 'valid_from' | 'valid_to' | 'used')
  | ('step_way' | 'tax_pct' | 'freight_code' | 'country_code' | 'product_code'),
  string
> & { mot_codes: string[]; steps: Record<keyof PriceStep, string>[] }
export const priceForm = (p: Partial<Price>): PriceForm => ({
  ...{ id: text(p.id), contract_id: text(p.contract_id), charge_code: text(p.charge_code) },
  ...{ basis: p.basis || 'CONSIGNMENT', price: text(p.price), minimum: text(p.minimum) },
  ...{ port_code: text(p.port_code), port_role: p.port_role || 'POD' },
  ...{ feet: text(p.feet), free_days: text(p.free_days) },
  ...{ valid_from: text(p.valid_from), valid_to: text(p.valid_to), used: text(p.used) },
  ...{ step_way: p.step_way || 'EACH', tax_pct: text(p.tax_pct), freight_code: text(p.freight_code) },
  ...{ country_code: text(p.country_code), product_code: text(p.product_code), mot_codes: p.mot_codes ?? [] },
  steps: (p.steps ?? []).map(s => ({ from: String(s.from), price: String(s.price) })),
})
/** The steps of weight or volume that a price can name: those of its modes of transport */
export const sizesFor = (sizes: Home['sizes'], f: Pick<PriceForm, 'basis' | 'mot_codes'>): Opt[] =>
  [
    ...new Set(
      sizes.filter(s => s.basis === f.basis && (!f.mot_codes.length || f.mot_codes.includes(s.mot))).map(s => s.code),
    ),
  ].map(value => ({ value, label: value }))
export const STEP_WAYS = [
  { value: 'EACH', label: 'Each price for its own part' },
  { value: 'ALL', label: 'The price reached for the whole quantity' },
]
/** Steps with nothing in them are left out, and a price for the whole consignment has none */
export const sentPrice = ({ used: _u, steps, ...f }: PriceForm) => ({
  ...f,
  steps: f.basis === 'CONSIGNMENT' ? [] : steps.filter(s => s.from || s.price),
})

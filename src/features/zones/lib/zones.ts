// Periods of customs custody, component certificates and valuation rules as the database gives them, with the words of their codes.
import { times } from '@/shared/lib/exact'
import type { Licence, Unlicensed } from './licences'
import { acceptedOf, difference, type Accepted, type AcceptedRow } from './shortage'
import type { Zone } from './zone'
import { taxForms, type Tax, type TaxForm } from './taxes'

export { difference }
type Opt = { value: string; label: string }

export type Period = {
  id: string
  regime: string
  first_day: string
  last_day: string
  status: 'OPEN' | 'CLOSED'
  reference: string | null
  note: string | null
  prepared_by: string | null
  closed_by: string | null
  closed_at: string | null
  last: boolean
}
export type PeriodLine = AcceptedRow & {
  item_code: string
  lot_no: string
  description: string | null
  uom: string | null
  opening: number
  received: number
  used: number
  released: number
  destroyed: number
  book: number
  counted: number | null
  reason: string | null
  /** Only for a zone: the four places the book is split over */
  in_store?: number | null
  in_work?: number | null
  in_products?: number | null
  waste?: number | null
}
export type Part = {
  kind: 'FOREIGN' | 'LOCAL'
  item_code: string
  lot_no: string | null
  quantity: number
  /** Empty only while a certificate starts from an order */
  value: number | null
  duty_rate_pct: number | null
  declaration_no: string | null
  line_no: number | null
}
export type Certificate = {
  id: string
  certificate_no: string
  regime: string
  item_code: string
  quantity: number
  uom: string
  made_on: string
  production_ref: string | null
  recipe_version: number | null
  currency: string
  manufacturing_cost: number | null
  operating_cost: number | null
  selling_price: number | null
  stock_value: number | null
  product_rate_pct: number | null
  rule_id: string | null
  status: 'DRAFT' | 'APPROVED' | 'RELEASED' | 'CANCELLED'
  release_ref: string | null
  released_on: string | null
  note: string | null
  reason: string | null
  prepared_by: string | null
  approved_by: string | null
  lines: Part[]
  taxes: Tax[]
  money: {
    foreign_value: number
    local_value: number
    margin: number | null
    basis: string | null
    customs_basis: number | null
    duty: number | null
    duty_product: number | null
  }
}
export type Rule = {
  id: string
  regime: string
  jurisdiction: string
  basis: string
  with_costs: boolean
  capped: boolean
  source_id: string
  effective_from: string
  effective_to: string | null
  note: string | null
  regulation: string
  article: string | null
  verified_on: string | null
  url: string | null
}
export type Lot = {
  regime: string
  item_code: string
  lot_no: string
  left: number
  uom: string | null
  unit_value: number | null
  rate_pct: number | null
  currency: string | null
}
export type Home = {
  is_admin: boolean
  on: boolean
  periods: Period[]
  certificates: Certificate[]
  licences: Licence[]
  unlicensed: Unlicensed[]
  rules: Rule[]
  sources: { id: string; module: string; regulation: string; article: string | null }[]
  lots: Lot[]
}

export const REGIMES: Opt[] = [
  { value: 'FREE_ZONE', label: 'Free zone' },
  { value: 'ECONOMIC_ZONE', label: 'Economic zone' },
  { value: 'TEMPORARY_ADMISSION', label: 'Temporary admission' },
  { value: 'BONDED', label: 'Bonded warehouse' },
]
/** The custody that is counted on a page: the mainland kinds are on the page of the free zones */
export const regimesOf = (zone: Zone) =>
  REGIMES.filter(r => (r.value === 'ECONOMIC_ZONE') === (zone === 'ECONOMIC_ZONE'))
export const BASES: Opt[] = [
  { value: 'FOREIGN_PARTS', label: 'Value of the foreign parts' },
  { value: 'PRODUCT_PRICE', label: 'Selling price of the product' },
]
export const labelIn = (list: Opt[], value: string | null) => list.find(x => x.value === value)?.label || value || '—'

/** What a step of a certificate is called and what it asks for */
export type Step = { action: 'APPROVE' | 'RELEASE' | 'BACK' | 'CANCEL'; label: string; from: Certificate['status'][] }
const STEPS: Step[] = [
  { action: 'APPROVE', label: 'APPROVE', from: ['DRAFT'] },
  { action: 'RELEASE', label: 'RELEASE FROM CUSTODY', from: ['APPROVED'] },
  { action: 'BACK', label: 'SEND BACK', from: ['APPROVED', 'RELEASED'] },
  { action: 'CANCEL', label: 'CANCEL CERTIFICATE', from: ['DRAFT', 'APPROVED'] },
]
export const stepsFor = (c: Pick<Certificate, 'status'>) => STEPS.filter(s => s.from.includes(c.status))

/** The counts of a period while they are typed, by goods and lot */
export type Count = Accepted & { counted: string; reason: string }
export type Counts = Record<string, Count>
export const lineKey = (l: Pick<PeriodLine, 'item_code' | 'lot_no'>) => `${l.item_code}|${l.lot_no}`
export const countsOf = (lines: PeriodLine[]): Counts =>
  Object.fromEntries(
    lines.map(l => [lineKey(l), { counted: l.counted?.toString() ?? '', reason: l.reason || '', ...acceptedOf(l) }]),
  )

/** The day after the last period of this regime: the next one starts there */
export function nextStart(periods: Period[], regime: string) {
  const last = periods
    .filter(p => p.regime === regime)
    .map(p => p.last_day)
    .sort()
    .at(-1)
  if (!last) return ''
  const day = new Date(`${last}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + 1)
  return day.toISOString().slice(0, 10)
}

export type PartForm = {
  id: number
  kind: Part['kind']
  item_code: string
  lot_no: string
  quantity: string
  value: string
}
export type CertificateForm = {
  id: string
  lines: PartForm[]
  taxes: TaxForm[]
} & Record<
  | 'certificate_no'
  | 'item_code'
  | 'quantity'
  | 'made_on'
  | 'production_ref'
  | 'currency'
  | 'manufacturing_cost'
  | 'operating_cost'
  | 'selling_price'
  | 'stock_value'
  | 'product_rate_pct'
  | 'note',
  string
>

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v))
/** A certificate as its window shows it; without one, an empty one of today */
export const certificateForm = (c: Partial<Certificate>, today: string): CertificateForm => ({
  id: c.id || '',
  certificate_no: text(c.certificate_no),
  item_code: text(c.item_code),
  quantity: text(c.quantity),
  made_on: c.made_on || today,
  production_ref: text(c.production_ref),
  currency: c.currency || 'EGP',
  manufacturing_cost: text(c.manufacturing_cost),
  operating_cost: text(c.operating_cost),
  selling_price: text(c.selling_price),
  stock_value: text(c.stock_value),
  product_rate_pct: text(c.product_rate_pct),
  note: text(c.note),
  lines: (c.lines || []).map((l, i) => ({
    ...{ id: i + 1, kind: l.kind, item_code: l.item_code, lot_no: text(l.lot_no) },
    ...{ quantity: text(l.quantity), value: text(l.value) },
  })),
  taxes: taxForms(c.taxes),
})
export const withPart = (f: CertificateForm, kind: Part['kind']): CertificateForm => ({
  ...f,
  lines: [
    ...f.lines,
    { id: 1 + Math.max(0, ...f.lines.map(l => l.id)), kind, item_code: '', lot_no: '', quantity: '', value: '' },
  ],
})
/** What a quantity of a lot is worth by its import; null when the import does not say */
export const partValue = (lot: Lot | undefined, quantity: string) =>
  lot?.unit_value == null || !Number(quantity) ? null : times(lot.unit_value, quantity)

const NO_RULE = {
  ...{ id: '', basis: 'FOREIGN_PARTS', with_costs: false, capped: false },
  ...{ source_id: '', effective_from: '', effective_to: '', note: '' },
}
/** A rule as its window shows it; without one, an empty one */
export const ruleForm = (r?: Rule): typeof NO_RULE => ({
  ...NO_RULE,
  ...r,
  effective_to: r?.effective_to || '',
  note: r?.note || '',
})
export type RuleForm = ReturnType<typeof ruleForm>

/** The law and its article in one line */
export const lawOf = (r: { regulation: string; article: string | null }) =>
  r.article ? `${r.regulation} · ${r.article}` : r.regulation

const written = (n: number | string | null | undefined, digits: number) =>
  n === null || n === undefined || n === '' ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: digits })
export const amount = (n?: number | string | null) => written(n, 2)
export const qty = (n?: number | string | null) => written(n, 6)

/** Is some of the book not in the store? Then whoever counts has to look at more than one place. */
export const spread = (l: PeriodLine) => !!(l.in_work || l.in_products || l.waste)

/** The rows of the file of a period, for the zone, for customs or for a spreadsheet */
export const periodFile = (p: Period, lines: PeriodLine[]) =>
  lines.map(l => ({
    REGIME: p.regime,
    'FIRST DAY': p.first_day,
    'LAST DAY': p.last_day,
    CODE: l.item_code,
    NAME: l.description,
    LOT: l.lot_no,
    UNIT: l.uom,
    OPENING: l.opening,
    RECEIVED: l.received,
    USED: l.used,
    RELEASED: l.released,
    DESTROYED: l.destroyed,
    BOOK: l.book,
    'IN STORE': l.in_store,
    'IN WORK': l.in_work,
    'IN PRODUCTS': l.in_products,
    'SCRAP AND LOSS': l.waste,
    COUNTED: l.counted,
    DIFFERENCE: difference(l.book, text(l.counted)),
    REASON: l.reason,
    ACCEPTED: l.accepted_qty,
    'SHARE OF LOSS %': l.accepted_pct,
    PAPER: l.accepted_ref,
  }))

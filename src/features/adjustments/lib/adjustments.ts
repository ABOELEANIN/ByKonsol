// The page LANDED COST ADJUSTMENTS as the database gives it, and its words.
import type { Opt } from '@/features/industrial/parts'
import type { Calc, Code } from '@/features/settlements/parts'
import type { Paper } from '@/shared/lib/papers'

type N = number | null
type S = string | null
export type Accounting = 'COST_OF_GOODS' | 'EXPENSE' | 'RECEIVABLE' | 'MEMO'
/** amount is in the currency of the books, source_amount in the currency of customs */
export type Part = {
  code: Code
  amount: number
  source_amount: number
  accounting: Accounting | null
  account: S
  basis: S
}
/** Where the material of a lot is */
export type Places = {
  raw_qty: number
  wip_qty: number
  made_qty: number
  sold_qty: number
  exported_qty: number
  scrapped_qty: number
  other_qty: number
}
export type Place = 'RAW' | 'WIP' | 'PRODUCTS' | 'SOLD' | 'SCRAPPED' | 'OTHER'
/** The cost of the lot when the first adjustment met it. It is never written again. */
export type FirstCost = {
  goods: N
  stock_charges: N
  expenses: N
  total: N
  per_unit: N
  kept_on: string
  invoice_value: N
  invoice_currency: S
  fx_rate: N
}
export type Lot = Places & {
  item_code: string
  lot_no: string
  name: S
  site_code: S
  supplier: S
  order_ref: S
  uom: S
  qty: number
  original: FirstCost
  /** What the lot costs without any adjustment; empty while something of it is not known */
  base_total: N
  earlier: number
  amounts: Partial<Record<Code, number>>
  capitalised: number
  places: Record<Place, number>
  by_hand_why: S
}
export type Status =
  | 'DRAFT'
  | 'REVIEWED'
  | 'APPROVED'
  | 'NOTIFIED'
  | 'ACKNOWLEDGED'
  | 'TREATED'
  | 'POSTED'
  | 'RECONCILED'
  | 'CLOSED'
  | 'DISPUTED'
  | 'WITHDRAWN'
/** A message to Finance about an adjustment; error says why it did not go out */
export type Notice = { nr: number; kind: string; sent_on: string; error: S; people: S }
/** What an entry has to show for an adjustment, and what it shows */
export type Check = {
  what: 'ORGANIZATION' | 'CURRENCY' | 'PERIOD' | 'TOTAL' | 'ACCOUNT'
  account: S
  needed: S
  shown: S
  fits: boolean
}
/** What another exchange rate made of the same money. It is not part of the settlement. */
export type FxDifference = {
  kind: 'PAYMENT' | 'CORRECTION'
  happened_on: string
  reference: string
  source_amount: number
  rate_books: number
  rate_then: N
  amount: N
}
export type Rate = {
  id: number
  from_currency: string
  to_currency: string
  rate: number
  rate_on: string
  source: string
  status: 'PROPOSED' | 'APPROVED' | 'REFUSED' | 'TAKEN_BACK'
  decided_why: S
  mine: boolean
  by: S
  decider: S
}
/** An entry as the accounting program gave it, debit equal to credit */
export type BookEntry = { entry_no: string; booked_on: string; currency: string; total: number }
export type BookRow = BookEntry & {
  lines: { account: string; debit: number; credit: number; text: string }[]
  file: string
  read_on: string
  by: S
  adjustment_no: S
}
export type Adjustment = {
  id: string
  adjustment_no: string
  version: number
  line_id: string
  settlement_id: S
  cause: string
  /** The currency of the books */
  currency: string
  /** The currency in which customs asked for it, and the rate between the two; empty when they are the same */
  source_currency: string
  book_rate: N
  fx_how: 'MULTIPLY' | 'DIVIDE' | null
  fx_on: S
  fx_source: S
  fx_rounding: number
  booked_on: string
  reference: string
  reason: string
  status: Status
  finance_person: S
  answer_by: S
  reverses_id: S
  reverses: S
  reversed_by: S
  mine: boolean
  to_me: boolean
  approved_on: S
  prepared: S
  reviewer: S
  approver: S
  finance: S
  organization: S
  year: S
  declaration_no: S
  line_no: number
  registered_on: S
  regime: string
  hs_code: S
  description: S
  imported: N
  import_uom: S
  customs_value: N
  value_currency: S
  fx_rate: N
  pof: S
  pod: S
  invoices: S
  shipment: S
  duty: N
  vat: N
  settlement: {
    settlement_no: string
    cause: string
    qty: N
    uom: S
    assessment_no: S
    calc: Calc
    paid: string
    used: { accepted: N; actual: N; excess: N; norms: S } | null
  } | null
  parts: Part[]
  lots: Lot[]
  events: { id: number; action: string; happened_on: string; reference: S; note: S; by: S }[]
  notices: Notice[]
  /** What the entry of the books has to show, and what it shows */
  books_total: number
  books: BookEntry | null
  checks: Check[]
  fx_differences: FxDifference[]
  papers: Paper[]
}
/** A settlement that customs assessed and that is not in the cost yet */
export type Waiting = {
  settlement_id: string
  settlement_no: string
  line_id: string
  cause: string
  assessment_no: S
  declaration_no: S
  line_no: number
  regime: string
  currency: string
  qty: N
  uom: S
  amounts: Record<Code, N>
  prepared: boolean
  /** How the app got on with preparing it by itself */
  job: { status: 'PENDING' | 'DONE' | 'FAILED' | 'NO_RATE'; error: S; tries: number; day: string } | null
}
export type LotNow = Places & { item_code: string; lot_no: string; qty: number }
export type ImportLine = {
  line_id: string
  declaration_no: S
  line_no: number
  description: S
  regime: string
  registered_on: S
  currency: string
  lots: LotNow[]
}
export type Home = {
  organization: string
  currency: string
  people: { id: string; name: S }[]
  adjustments: Adjustment[]
  books: BookRow[]
  rates: Rate[]
  waiting: Waiting[]
  lines: ImportLine[]
}

export const CAUSES: Opt[] = [
  { value: 'ICA_DEVIATION', label: 'More used than the authority accepts' },
  { value: 'EXCESS_LOSS', label: 'More lost in production than accepted' },
  { value: 'REASSESSMENT', label: 'Customs assessed anew' },
  { value: 'TAD_SETTLEMENT', label: 'Temporary admission settled' },
  { value: 'FZN_SETTLEMENT', label: 'Free zone settled' },
  { value: 'EZN_SETTLEMENT', label: 'Economic zone settled' },
  { value: 'ADDITIONAL_DUTY', label: 'Additional duty' },
  { value: 'MONTHLY_CHARGE', label: 'Additional monthly charge' },
  { value: 'VAT_ADJUSTMENT', label: 'VAT corrected' },
  { value: 'DRAWBACK_REFUND', label: 'Drawback refund' },
  { value: 'EXCEPTIONAL_REFUND', label: 'Refund for refused goods' },
  { value: 'DECISION_REVERSED', label: 'Customs took a decision back' },
  { value: 'OTHER', label: 'Another correction' },
]
export const STATUSES: Opt[] = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'REVIEWED', label: 'Reviewed' },
  { value: 'APPROVED', label: 'Approved, Finance not informed yet' },
  { value: 'NOTIFIED', label: 'Finance informed' },
  { value: 'ACKNOWLEDGED', label: 'Confirmed by Finance' },
  { value: 'TREATED', label: 'Treatment approved by Finance' },
  { value: 'POSTED', label: 'Written in the books' },
  { value: 'RECONCILED', label: 'Checked against the books' },
  { value: 'CLOSED', label: 'Closed' },
  { value: 'DISPUTED', label: 'Finance disagrees' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
]
export const ACTIONS: Opt[] = [
  { value: 'PREPARED', label: 'Prepared' },
  { value: 'BACK', label: 'Sent back to draft' },
  { value: 'APPROVED', label: 'Approved' },
  ...STATUSES.filter(s => s.value !== 'APPROVED'),
]
export const RATE_STATES: Opt[] = [
  { value: 'PROPOSED', label: 'Waits for approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REFUSED', label: 'Refused' },
  { value: 'TAKEN_BACK', label: 'Taken back' },
]
export const CHECKS: Opt[] = [
  { value: 'ORGANIZATION', label: 'Organization' },
  { value: 'CURRENCY', label: 'Currency' },
  { value: 'PERIOD', label: 'Month' },
  { value: 'TOTAL', label: 'Total' },
  { value: 'ACCOUNT', label: 'Account' },
]
export const FX_KINDS: Opt[] = [
  { value: 'PAYMENT', label: 'Paid at another rate' },
  { value: 'CORRECTION', label: 'Written again at another rate' },
]
export const NOTICES: Opt[] = [
  { value: 'FIRST', label: 'First message' },
  { value: 'REMINDER', label: 'Reminder' },
  { value: 'ESCALATION', label: 'To the managers' },
]
export const PLACES: { value: Place; label: string }[] = [
  { value: 'RAW', label: 'Material in stock' },
  { value: 'WIP', label: 'Work in progress' },
  { value: 'PRODUCTS', label: 'Finished goods' },
  { value: 'SOLD', label: 'Cost of goods sold' },
  { value: 'SCRAPPED', label: 'Scrapped' },
  { value: 'OTHER', label: 'Other' },
]
export const QUANTITIES: { key: keyof Places; label: string }[] = [
  { key: 'raw_qty', label: 'STILL IN STOCK' },
  { key: 'wip_qty', label: 'IN WORK' },
  { key: 'made_qty', label: 'IN FINISHED GOODS' },
  { key: 'sold_qty', label: 'SOLD' },
  { key: 'exported_qty', label: 'EXPORTED' },
  { key: 'scrapped_qty', label: 'SCRAPPED' },
  { key: 'other_qty', label: 'OTHER' },
]

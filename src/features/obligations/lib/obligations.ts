// The page CUSTOMS OBLIGATIONS as the database gives it, its words, and how its numbers came out.
import type { LetterWait } from '@/features/industrial/letters'
import type { Opt } from '@/features/industrial/parts'
import type { Paper } from '@/shared/lib/papers'

type N = number | null
type S = string | null
/** One kind of charge of one import line. Each question has a number of its own. */
export type Charge = {
  component: string
  /** The amount is an estimate: customs has not said it yet */
  provisional: boolean
  paid_known: boolean
  /** Empty while the rate of exchange is unknown */
  assessed: N
  increased: number
  reduced: number
  exempt: number
  paid: number
  discharged: number
  outstanding: N
  suspended: N
  deferred: N
  payable: N
  disputed: number
  refunded: number
  recovery: S
  accounting: S
  account: S
}
export type ImportLine = {
  line_id: string
  declaration_id: string
  declaration_no: S
  line_no: number
  item_code: S
  description: S
  hs_code: S
  regime: string
  status: string
  registered_on: S
  released_on: S
  customs_value: N
  value_currency: S
  currency: string
  office: S
  discharge: S
  parts: Charge[]
}
export type Change = {
  id: number
  line_id: string
  component: string
  kind: string
  amount: number
  happened_on: string
  until_day: S
  reference: S
  basis: N
  rate_pct: N
  rule: S
  note: S
  reverses_id: N
  status: 'DRAFT' | 'APPROVED' | 'REFUSED'
  decided_why: S
  declaration_no: S
  line_no: number
  currency: string
  by: S
  decider: S
  reversed: boolean
}
export type Treatment = {
  id: number
  component: string
  regime: string
  accounting: string
  recovery: string
  account: S
  basis: string
  valid_from: string
  by: S
}
export type Cover = {
  declaration_id: string
  declaration_no: S
  regime: string
  currency: string
  needed: number
  covered: number
  unsecured: number
  other_currency: boolean
}
export type Home = {
  organization: string
  me: S
  lines: ImportLine[]
  moves: Change[]
  treatments: Treatment[]
  cover: Cover[]
  waits?: LetterWait[]
}

export type Release = {
  id: string
  move_no: string
  module: string
  item_code: S
  lot_no: S
  machine_id: S
  machine: S
  qty: N
  uom: S
  authority_no: S
  authority_on: S
  new_line_id: S
  source_no: S
  source_line: N
  new_no: S
  new_line: N
  new_status: S
  currency: S
  taxes: { tax_type: string; amount: N; paid: N; provisional: boolean }[]
  credit: number
  credit_basis: S
  note: S
  reason: S
  status: 'DRAFT' | 'APPROVED' | 'DONE' | 'WITHDRAWN' | 'REVERSED'
  done_on: S
  prepared: S
  approver: S
  papers: Paper[]
}
export type Lot = {
  item_code: string
  lot_no: string
  module: string
  deadline: S
  balance: number
  free: number
  uom: string
  name: S
  declaration_no: S
}
export type FreeMachine = {
  id: string
  name: string
  serial_no: S
  declaration_no: S
  duty: N
  currency: S
  month_pct: N
  credit: N
}
export type NewLine = {
  line_id: string
  declaration_no: S
  line_no: number
  item_code: S
  description: S
  quantity: N
  uom: S
  status: string
}
export type Releases = { moves: Release[]; lots: Lot[]; machines: FreeMachine[]; declarations: NewLine[] }

export const CHARGES: Opt[] = [
  { value: 'DUTY', label: 'Customs duty' },
  { value: 'VAT', label: 'VAT' },
  { value: 'ADDITIONAL_DUTY', label: 'Additional customs duty' },
  { value: 'MONTHLY_CHARGE', label: 'Additional monthly charge' },
  { value: 'VAT_ON_MONTHLY_CHARGE', label: 'VAT on the monthly charge' },
  { value: 'OTHER_DUTY', label: 'Other duty' },
  { value: 'OTHER_TAX', label: 'Other tax' },
  { value: 'FEE', label: 'Customs fee' },
]
/** What can change on a charge. A reversal is made from the change itself. */
export const CHANGES: Opt[] = [
  { value: 'PAYMENT', label: 'Payment to customs' },
  { value: 'INCREASE', label: 'Customs asks for more' },
  { value: 'REDUCTION', label: 'Customs asks for less' },
  { value: 'EXEMPTION', label: 'Exempted by a decision' },
  { value: 'DEFERRAL', label: 'Customs waits until a day' },
  { value: 'DISPUTE', label: 'We dispute it' },
  { value: 'DISPUTE_END', label: 'The dispute ended' },
  { value: 'DISCHARGE', label: 'Discharged by customs' },
]
export const REVERSAL = { value: 'REVERSAL', label: 'Reversed' }
export const REGIMES: Opt[] = [
  { value: 'HOME_USE', label: 'Home use' },
  { value: 'TEMP_ADMISSION', label: 'Temporary admission' },
  { value: 'TEMP_IMPORT', label: 'Temporary import' },
  { value: 'FREE_ZONE', label: 'Free zone' },
  { value: 'ECONOMIC_ZONE', label: 'Economic zone' },
  { value: 'DRAWBACK', label: 'Drawback' },
  { value: 'QIZ', label: 'QIZ' },
]
export const ANY_REGIME = { value: 'ANY', label: 'Any regime' }
/** Transit and re-export have no treatment of their own, and still stand in the list of what is owed */
export const ALL_REGIMES = [
  ...REGIMES,
  { value: 'TRANSIT', label: 'Transit' },
  { value: 'RE_EXPORT', label: 'Re-export' },
]
export const ACCOUNTING: Opt[] = [
  { value: 'COST_OF_GOODS', label: 'Cost of the goods' },
  { value: 'EXPENSE', label: 'Expense' },
  { value: 'RECEIVABLE', label: 'Money to get back' },
  { value: 'MEMO', label: 'Only noted, not booked' },
]
export const RECOVERY: Opt[] = [
  { value: 'YES', label: 'Comes back' },
  { value: 'NO', label: 'Does not come back' },
  { value: 'DEPENDS', label: 'Comes back under conditions' },
]
export const MODULES: Opt[] = [
  { value: 'TAD', label: 'Temporary admission' },
  { value: 'FZN', label: 'Free zone' },
  { value: 'EZN', label: 'Economic zone' },
  { value: 'TMP', label: 'Temporary import' },
]

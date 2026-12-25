// The page CUSTOMS SETTLEMENTS as the database gives it, and its words.
import type { Opt } from '@/features/industrial/parts'
import type { Paper } from '@/shared/lib/papers'

type N = number | null
type S = string | null
export type Code =
  | 'DUTY_PRINCIPAL_DUE'
  | 'ADDITIONAL_CUSTOMS_CHARGE'
  | 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE'
  | 'OTHER_DUTY_ADJUSTMENT'
  | 'OTHER_VAT_ADJUSTMENT'
/** One part of the duty with the months it bears the charge: paid parts stop on their day */
export type ChargePart = { amount: number; from: string; until: string; months: number; charge: number; paid: boolean }
export type Calc = {
  from: string
  until: string
  month_pct: number
  part_month: string
  parts: ChargePart[]
  charge: number
  /** Empty while nobody knows the rate: then the VAT and the total are not known either */
  vat_pct: N
  vat_from: 'RULE' | 'DECLARATION'
  vat: N
  additional: N
  total: N
}
export type Payment = {
  id: number
  paid_on: string
  receipt: string
  duty: number
  charge: number
  vat: number
  other_duty: number
  other_vat: number
  undone_why: S
  by: S
}
export type Kept = { stage: 'CALCULATED' | 'SUBMITTED' | 'ASSESSED'; code: Code; amount: number; as_of: string }
export type Sum = { code: Code; amount: N; paid: number; assessed: boolean }
export type Settlement = {
  id: string
  settlement_no: string
  line_id: string
  year_id: S
  year: S
  report_id: S
  product: S
  qty: N
  uom: S
  cause: string
  principal: number
  vat_on_duty: number
  other_duty: number
  currency: string
  counts_from: string
  counts_until: S
  found_on: S
  required_on: string
  due_on: S
  internal: 'DRAFT' | 'REVIEWED' | 'APPROVED' | 'WITHDRAWN'
  customs: 'NOT_SENT' | 'SUBMITTED' | 'ASSESSED' | 'ACCEPTED' | 'DISPUTED' | 'CLOSED'
  paid: 'NOT_PAID' | 'PARTLY_PAID' | 'PAID'
  submitted_on: S
  assessed_on: S
  assessment_no: S
  authorised_at: S
  authoriser: S
  finance_at: S
  finance: S
  mine: boolean
  prepared: S
  approver: S
  declaration_no: S
  line_no: number
  registered_on: string
  released_on: S
  regime: string
  item_code: S
  description: S
  hs_code: S
  origin: S
  imported: N
  import_uom: S
  customs_value: N
  value_currency: S
  fx_rate: N
  duty_rate: N
  pof: S
  pod: S
  lots: S
  calc: Calc
  rule: { regime: string; valid_from: string; starts_at: string; basis: string; own: boolean; confirmed: boolean }
  sums: Sum[]
  kept: Kept[]
  payments: Payment[]
  events: { id: number; action: string; happened_on: string; reference: S; note: S; by: S }[]
  papers: Paper[]
}
export type Rule = {
  id: number
  regime: string
  month_pct: number
  part_month: string
  starts_at: string
  vat_pct: N
  basis: string
  valid_from: string
  own: boolean
  confirmed: boolean
  by: S
}
/** Too much material that a yearly report found and nobody has settled */
export type Found = {
  report_id: string
  year: string
  line_id: string
  declaration_no: S
  line_no: number
  regime: string
  registered_on: S
  product: string
  material: string
  treatment: 'OVERCLAIM' | 'DUTY_DUE'
  uom: S
  currency: S
  qty: number
  duty: N
  vat: N
}
export type ImportLine = {
  line_id: string
  declaration_no: S
  line_no: number
  description: S
  regime: string
  registered_on: string
  currency: string
  duty: N
  vat: N
}
export type Home = {
  organization: string
  settlements: Settlement[]
  rules: Rule[]
  found: Found[]
  lines: ImportLine[]
}

export const AMOUNTS: { value: Code; label: string }[] = [
  { value: 'DUTY_PRINCIPAL_DUE', label: 'Duty that is due' },
  { value: 'ADDITIONAL_CUSTOMS_CHARGE', label: 'Additional monthly charge' },
  { value: 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE', label: 'VAT on the monthly charge' },
  { value: 'OTHER_DUTY_ADJUSTMENT', label: 'Other duty' },
  { value: 'OTHER_VAT_ADJUSTMENT', label: 'VAT on the duty' },
]
export const INTERNAL: Opt[] = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'REVIEWED', label: 'Reviewed' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
]
export const CUSTOMS: Opt[] = [
  { value: 'NOT_SENT', label: 'Not sent yet' },
  { value: 'SUBMITTED', label: 'Sent to customs' },
  { value: 'ASSESSED', label: 'Assessed by customs' },
  { value: 'ACCEPTED', label: 'Assessment accepted' },
  { value: 'DISPUTED', label: 'Disputed' },
  { value: 'CLOSED', label: 'Closed by customs' },
]
export const PAID: Opt[] = [
  { value: 'NOT_PAID', label: 'Not paid' },
  { value: 'PARTLY_PAID', label: 'Partly paid' },
  { value: 'PAID', label: 'Fully paid' },
]
export const PART_MONTH: Opt[] = [
  { value: 'FULL', label: 'A part of a month counts as a month' },
  { value: 'NONE', label: 'Only whole months count' },
  { value: 'DAYS', label: 'A part of a month counts by its days' },
]
export const STARTS: Opt[] = [
  { value: 'REGISTERED', label: 'The day the import declaration was registered' },
  { value: 'RELEASED', label: 'The day the goods were released' },
  { value: 'DUE', label: 'The day the duty is due' },
]
export const TREATMENTS: Opt[] = [
  { value: 'INFORMATION', label: 'For information' },
  { value: 'OVERCLAIM', label: 'Too much claimed back' },
  { value: 'DUTY_DUE', label: 'Duty is due' },
]
export const ACTIONS: Opt[] = [
  { value: 'PREPARED', label: 'Prepared' },
  { value: 'REVIEW', label: 'Reviewed' },
  { value: 'BACK', label: 'Sent back to draft' },
  { value: 'APPROVE', label: 'Approved' },
  { value: 'SUBMIT', label: 'Sent to customs' },
  { value: 'ASSESS', label: 'Assessed by customs' },
  { value: 'DISPUTE', label: 'Disputed' },
  { value: 'ACCEPT', label: 'Assessment accepted' },
  { value: 'AUTHORISE', label: 'Payment allowed' },
  { value: 'PAID', label: 'Payment written down' },
  { value: 'PAYMENT_UNDONE', label: 'Payment undone' },
  { value: 'FINANCE', label: 'Confirmed by Finance' },
  { value: 'CLOSE', label: 'Closed by customs' },
  { value: 'WITHDRAW', label: 'Withdrawn' },
]

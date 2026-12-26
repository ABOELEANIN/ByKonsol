// The page YEARLY RECONCILIATION as the database gives it, and its words.
import type { Opt } from '@/features/industrial/parts'
import type { Settlement } from '@/features/settlements/parts'
import type { Paper } from '@/shared/lib/papers'

type N = number | null
type S = string | null
export type Period = {
  id: number
  kind: 'MONTH' | 'CUSTOMS' | 'ADJUSTMENT'
  starts_on: string
  ends_on: string
  close_by: S
  locked_on: S
  by: S
}
export type Step = {
  id: number
  step: string
  done_on: string
  reference: S
  note: S
  undone_why: S
  by: S
}
export type ReportHead = {
  id: string
  version: number
  status: 'CURRENT' | 'REPLACED'
  note: S
  day: string
  mine: boolean
  by: S
  papers: Paper[]
  steps: Step[]
}
export type YearEvent = { id: number; what: string; kind: S; starts_on: S; note: S; day: string; by: S }
export type Year = {
  id: string
  code: string
  starts_on: string
  ends_on: string
  close_by: S
  responsible: S
  person: S
  note: S
  status: 'OPEN' | 'CLOSED'
  periods: Period[]
  events: YearEvent[]
  reports: ReportHead[]
  settlements: { all: number; open: number; authorised: number; assessed: number; adjusted: number; informed: number }
  /** What still stands between the year and its closing, counted in the books */
  still_open: { code: string; n: number; what: S }[]
}
export type Home = { organization: string; people: { id: string; name: S }[]; years: Year[] }

/** One product, material, stage and lot */
export type Line = {
  site_code: S
  product: string
  product_name?: S
  material: string
  material_name?: S
  stage: S
  lot_no: S
  uom: S
  regime: string
  treatment: string
  declaration_no: S
  line_no: N
  registered_on: S
  pof?: S
  pod?: S
  figures: S
  produced: N
  opening: N
  issued: N
  added: N
  returned: N
  content: N
  closing: N
  scrap: N
  waste: N
  loss: N
  by_product: N
  other_out: N
  unexplained: N
  standard: N
  submitted: N
  accepted: N
  actual: N
  /** Too much against the accepted figures; empty where there are none */
  excess: N
  /** Less than accepted: it is shown and never taken off another import line */
  favourable: N
  duty: N
  vat: N
  currency: S
  flags: string[]
}
export type Lot = {
  item_code: string
  lot_no: string
  regime: string
  declaration_no: S
  line_no: N
  registered_on: S
  hs_code: S
  origin: S
  pof: S
  pod: S
  uom: S
  received: number
  exported: number
  released: number
  balance: number
}
export type Report = {
  id: string
  version: number
  day: string
  head: {
    name_en: S
    name_ar: S
    tax_id: S
    code: string
    starts_on: string
    ends_on: string
    licences: { kind: string; licence_no: string; site_code: S; valid_from: S; valid_to: S }[]
  }
  lots: Lot[]
  lines: Line[]
  approvals: {
    norm_no: string
    version: number
    item_code: string
    document_no: S
    document_on: S
    valid_from: S
    valid_to: S
  }[]
  settlements: Settlement[]
  papers: Paper[]
}

export const PERIODS: Opt[] = [
  { value: 'MONTH', label: 'Accounting period' },
  { value: 'CUSTOMS', label: 'Period of reports to customs' },
  { value: 'ADJUSTMENT', label: 'Adjustment period' },
]
export const EVENTS: Opt[] = [
  { value: 'PERIOD_CLOSED', label: 'Period closed' },
  { value: 'PERIOD_REOPENED', label: 'Period reopened' },
  { value: 'YEAR_CLOSED', label: 'Year closed' },
  { value: 'YEAR_REOPENED', label: 'Year reopened' },
]
export const BLOCKERS: Opt[] = [
  { value: 'PERIODS', label: 'Periods that are not closed' },
  { value: 'NO_REPORT', label: 'The yearly report is not prepared' },
  { value: 'REPORT_OLD', label: 'Something was written down after the report: prepare a new version' },
  { value: 'STEPS', label: 'Steps of the report that are not done' },
  { value: 'SETTLEMENTS', label: 'Settlements that customs has not closed or that are not paid' },
  { value: 'DIFFERENCES', label: 'Differences without an answer' },
  { value: 'GAPS', label: 'Something is missing in the numbers' },
  { value: 'GUARANTEES', label: 'Guarantees that were not adjusted' },
  { value: 'CUSTODY', label: 'Custody periods that were not counted and closed' },
  { value: 'COSTS', label: 'Settlements that Finance has not booked in the landed cost' },
]
export const FLAGS: Opt[] = [
  { value: 'NO_ACCEPTANCE', label: 'No accepted figures on that day' },
  { value: 'NOT_IN_ACCEPTANCE', label: 'This material is not in the accepted figures' },
  { value: 'NO_SHARE', label: 'Several imports without an approved share' },
  { value: 'OVER_ACCEPTED', label: 'More than accepted' },
  { value: 'NOT_EXPLAINED', label: 'Something is not explained' },
  { value: 'NO_LOT', label: 'No lot is written down' },
  { value: 'NO_DECLARATION', label: 'No import declaration' },
  { value: 'NO_DUTY', label: 'The duty is not known' },
]

// The twenty-two customs reports of the plan: fifteen are read here, seven stand on the page that does their work (docs/adr/0112).
import { STEPS } from '@/features/clearance/steps'
import { ABOUT, FOUND_ABOUT, FOUND_BY, FOUND_KINDS, STAGES } from '@/features/disputes/words'
import type { ReportCell, ReportPart } from '@/features/documents/print'
import { REGIMES } from '@/shared/lib/regimes'

export type Cell = string | number | null
type Words = Record<string, string>
/** DAY and TEXT are shown as they are, WORD is a code with its name, NUM a number, MONEY an amount in the currency of the last column */
type Col = { head: string; kind: 'DAY' | 'TEXT' | 'WORD' | 'NUM' | 'MONEY'; words?: Words }
export type Report = {
  code: string
  name: string
  group: string
  period?: boolean
  cols?: Col[]
  page?: string
  note?: string
}

const text = (head: string): Col => ({ head, kind: 'TEXT' })
const day = (head: string): Col => ({ head, kind: 'DAY' })
const num = (head: string): Col => ({ head, kind: 'NUM' })
const money = (head: string): Col => ({ head, kind: 'MONEY' })
const word = (head: string, words: Words = {}): Col => ({ head, kind: 'WORD', words })

const REGIME: Words = Object.fromEntries(REGIMES.map(r => [r.value, r.label]))
const DECLARED: Words = {
  ...{ DRAFT: 'Draft', LODGED: 'Lodged', INSPECTION: 'Inspection', ASSESSED: 'Assessed', PAID: 'Paid' },
  RELEASED: 'Released',
}
const SHIPMENT: Words = {
  PENDING: 'Not started',
  ACTIVE: 'In progress',
  IN_PROGRESS: 'In progress',
  BLOCKED: 'Blocked',
}
const FLOW: Words = { FIN: 'FIN', FOU: 'FOU', LIN: 'LIN', LOU: 'LOU' }
const LOOKED: Words = {
  ...{ INSPECTION: 'Inspection', SAMPLE: 'Sample', AUTHORITY: 'Flow of an authority' },
}
const LOOKED_AT: Words = {
  ...{ OPEN: 'Result not known yet', START: 'To be requested', WAIT: 'Under review', BACK: 'Returned for completion' },
  ...{ SAMPLES: 'Samples taken', LAB: 'In the laboratory', CUSTODY: 'Under custody', REFUSED: 'Refused' },
  APPEAL: 'Re-test or appeal',
}
const NUMBER: Words = {
  ...{ MISSING: 'Not requested yet', EXEMPT: 'Not needed', REQUESTED: 'Requested', APPROVED: 'Approved' },
  ...{ REJECTED: 'Refused', USED: 'Used', EXPIRED: 'Expired', CANCELLED: 'Cancelled', ISSUED: 'Issued' },
  WAITS_APPROVAL: 'Waits for an approval',
}
const WHO: Words = {
  ...{ LOGISTICS: 'Logistics', BROKER: 'Customs', CUSTOMS: 'Customs', FINANCE: 'Finance', FACTORY: 'Factory' },
}

const DECLARATIONS = [
  ...[day('DAY'), text('DECLARATION'), text('SHIPMENT'), word('REGIME', REGIME), text('CUSTOMS OFFICE')],
  ...[text('CUSTOMS BROKER'), word('STATUS', DECLARED), num('LINES'), money('CUSTOMS VALUE'), text('CURRENCY')],
]
const AGES = [
  ...[num('DECLARATIONS'), num('RELEASED'), num('DAYS TO RELEASE'), num('STILL OPEN')],
  ...[num('DAYS OPEN, ON AVERAGE'), num('DAYS OPEN, THE OLDEST')],
]
const TAXES = [num('LINES'), money('DUTY'), money('VAT'), money('OTHER CHARGES'), text('CURRENCY')]

const SHIPMENTS = 'SHIPMENTS AND DECLARATIONS'
const MONEY = 'DUTIES AND COSTS'
const REGIMES_GROUP = 'REGIMES AND ZONES'
const CONTROL = 'CONTROL AND AGREEMENTS'
/** In the order of the plan, by group */
export const REPORTS: Report[] = [
  { code: 'DAILY_IMPORT', name: 'Daily import report', group: SHIPMENTS, period: true, cols: DECLARATIONS },
  { code: 'DAILY_EXPORT', name: 'Daily export report', group: SHIPMENTS, period: true, cols: DECLARATIONS },
  {
    ...{ code: 'SHIPMENT_AGE', name: 'Open shipments by age', group: SHIPMENTS },
    cols: [
      ...[text('SHIPMENT'), word('FLOW', FLOW), word('STATUS', SHIPMENT), day('OPENED ON'), num('DAYS OPEN')],
      ...[day('ARRIVED AT THE PORT'), word('LAST EVENT')],
    ],
  },
  {
    ...{ code: 'OFFICE_AGE', name: 'Clearance time by customs office', group: SHIPMENTS, period: true },
    cols: [text('CUSTOMS OFFICE'), ...AGES],
  },
  {
    ...{ code: 'BROKER_AGE', name: 'Performance of customs brokers', group: SHIPMENTS, period: true },
    cols: [
      ...[text('CUSTOMS BROKER'), ...AGES, num('RELEASED IN TIME, %'), num('WITHOUT CORRECTION, %')],
      ...[num('WITHOUT PENALTY, %'), num('SCORE, %')],
    ],
    note: 'Half for a release within three days of lodging, a quarter for no corrections, a quarter for no penalties.',
  },
  {
    ...{ code: 'INSPECTION_AGE', name: 'Open inspections by age', group: SHIPMENTS },
    cols: [
      ...[text('SHIPMENT'), text('AUTHORITY'), text('REFERENCE'), word('KIND', LOOKED), word('STATUS', LOOKED_AT)],
      ...[day('SINCE'), num('DAYS OPEN')],
    ],
  },
  {
    ...{ code: 'MISSING_PAPERS', name: 'Missing documents', group: SHIPMENTS },
    cols: [
      ...[text('SHIPMENT'), word('FLOW', FLOW), word('WHAT IS MISSING', STEPS), word('TEAM', WHO), day('LAST DAY')],
      num('DAYS OPEN'),
    ],
  },
  {
    ...{ code: 'ACID_UCR', name: 'ACID and UCR numbers', group: SHIPMENTS },
    cols: [
      ...[text('SHIPMENT'), word('KIND', { ACID: 'ACID', UCR: 'UCR' }), text('NUMBER'), word('STATUS', NUMBER)],
      ...[day('SINCE'), day('VALID UNTIL')],
    ],
  },
  {
    ...{ code: 'DUTY_ITEM', name: 'Duties by item', group: MONEY, period: true },
    cols: [text('ITEM'), text('NAME'), ...TAXES],
  },
  {
    ...{ code: 'DUTY_HS', name: 'Duties by HS code', group: MONEY, period: true },
    cols: [text('HS CODE'), text('NAME'), ...TAXES],
  },
  { code: 'COST_SHIPMENT', name: 'Customs cost of a shipment', group: MONEY, page: '/customs/finance' },
  { code: 'COST_CONTAINER', name: 'Customs cost of a container', group: MONEY, page: '/customs/landed-cost' },
  {
    ...{ code: 'REGIME_LIABILITY', name: 'Open duties by regime', group: REGIMES_GROUP },
    cols: [
      ...[word('REGIME', REGIME), num('LINES'), money('DUTY SUSPENDED'), money('VAT SUSPENDED')],
      ...[money('OTHER CHARGES SUSPENDED'), money('STILL TO PAY'), text('CURRENCY')],
    ],
  },
  { code: 'GUARANTEES', name: 'Guarantees and their last days', group: REGIMES_GROUP, page: '/customs/claims' },
  {
    ...{ code: 'TAD', name: 'Balance of temporary admission', group: REGIMES_GROUP },
    page: '/customs/claims?tab=TAD',
  },
  { code: 'DRAWBACK', name: 'Drawback claims by age', group: REGIMES_GROUP, page: '/customs/claims?tab=DRAWBACK' },
  { code: 'TMP', name: 'Last days of temporary release', group: REGIMES_GROUP, page: '/customs/claims' },
  { code: 'FREE_ZONE', name: 'Reconciliation of free zones', group: REGIMES_GROUP, page: '/customs/reconciliation' },
  {
    ...{ code: 'EZ_COMPONENTS', name: 'Foreign components in economic zones', group: REGIMES_GROUP, period: true },
    cols: [
      ...[text('ITEM'), text('NAME'), num('BALANCE AT FIRST'), num('CAME IN'), num('USED'), num('RELEASED')],
      ...[num('DESTROYED'), num('BALANCE NOW'), text('UNIT')],
    ],
  },
  {
    ...{ code: 'AGREEMENTS', name: 'Use of trade agreements', group: CONTROL, period: true },
    cols: [
      ...[text('AGREEMENT'), num('LINES'), num('WITH A PROOF OF ORIGIN'), money('CUSTOMS VALUE'), money('DUTY SAVED')],
      ...[num('WITHOUT A KNOWN RATE'), text('CURRENCY')],
    ],
  },
  {
    ...{ code: 'DISPUTES', name: 'Open disputes with customs', group: CONTROL },
    cols: [
      ...[text('NUMBER'), text('SUBJECT'), word('ABOUT', ABOUT), word('STATUS', STAGES), day('OPENED ON')],
      ...[num('DAYS OPEN'), day('APPEAL BY'), money('AMOUNT'), text('CURRENCY')],
    ],
  },
  {
    ...{ code: 'FINDINGS', name: 'Findings of checks after clearance', group: CONTROL, period: true },
    cols: [
      ...[text('TITLE'), word('KIND', FOUND_KINDS), word('ABOUT', FOUND_ABOUT), word('FOUND BY', FOUND_BY)],
      ...[day('FOUND ON'), day('DUE ON'), day('DONE ON'), money('AMOUNT'), text('CURRENCY')],
    ],
  },
]
export const reportOf = (code: string) => REPORTS.find(r => r.code === code)
/** The reports of each group, in their order */
export const GROUPS = [...new Set(REPORTS.map(r => r.group))].map(name => ({
  name,
  reports: REPORTS.filter(r => r.group === name),
}))

/** How a cell is shown; null = a dash */
export function shown(v: Cell, col: Col): string | null {
  if (v === null || v === '') return null
  if (col.kind === 'WORD') return col.words?.[v] ?? String(v)
  if (col.kind === 'MONEY')
    return Number(v).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  if (col.kind === 'NUM') return Number(v).toLocaleString('en', { maximumFractionDigits: 3 })
  return String(v)
}
const printed = (v: Cell, col: Col): ReportCell => {
  if (v === null || v === '') return null
  if (col.kind === 'WORD') return { say: [shown(v, col) as string] }
  return col.kind === 'NUM' || col.kind === 'MONEY' ? Number(v) : String(v)
}
/** The report for the printer and for Excel */
export const paperOf = (r: Report, rows: Cell[][]): ReportPart[] => [
  {
    title: r.name,
    heads: (r.cols ?? []).map(c => c.head),
    rows: rows.map(row => (r.cols ?? []).map((c, i) => printed(row[i] ?? null, c))),
  },
]
/** The name of the file: customs-daily-import */
export const fileOf = (r: Report) => `customs-${r.code.toLowerCase().replaceAll('_', '-')}`

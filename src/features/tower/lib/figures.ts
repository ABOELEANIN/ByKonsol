// The eighteen key figures of customs (docs/adr/0112). A figure without its data is "not available yet", never zero.
export type KeyFigure = { kind: string; amount: number | null; currency: string | null; n: number; unknown: number }
type Shape = 'COUNT' | 'HOURS' | 'DAYS' | 'PERCENT' | 'MONEY'
/** period = counted between the two days; the others say how it is now */
type Spec = { kind: string; name: string; shape: Shape; page: string; period?: boolean; note: string }

const MONEY = 'MONEY' as const
export const FIGURES: Spec[] = [
  {
    ...{ kind: 'FILES', name: 'Active customs files', shape: 'COUNT', page: '/customs/files' },
    note: 'Customs files that are not closed',
  },
  {
    ...{ kind: 'IMPORTS_WAITING', name: 'Pending import clearance', shape: 'COUNT', page: '/customs/files' },
    note: 'Import files that customs did not release yet',
  },
  {
    ...{ kind: 'EXPORTS_WAITING', name: 'Pending export clearance', shape: 'COUNT', page: '/customs/files' },
    note: 'Export files that customs did not release yet',
  },
  {
    ...{ kind: 'CLEARANCE_HOURS', name: 'Average clearance time', shape: 'HOURS', page: '/customs', period: true },
    note: 'From lodging a declaration to its release',
  },
  {
    ...{ kind: 'PORT_DAYS', name: 'Average time in the port', shape: 'DAYS', page: '/warehouse', period: true },
    note: 'From arrival to gate out, for each container or truck',
  },
  {
    ...{ kind: 'DUTY_PAID', name: 'Customs duty paid', shape: MONEY, page: '/customs/finance', period: true },
    note: 'Duty of import declarations',
  },
  {
    ...{ kind: 'VAT_PAID', name: 'Import VAT paid', shape: MONEY, page: '/customs/finance', period: true },
    note: 'VAT of import declarations',
  },
  {
    ...{ kind: 'SUSPENDED', name: 'Suspended liabilities', shape: MONEY, page: '/customs/obligations' },
    note: 'Duties and taxes that are due only when goods stay in the country',
  },
  {
    ...{ kind: 'GUARANTEES_USED', name: 'Guarantees in use', shape: MONEY, page: '/customs/claims' },
    note: 'What customs holds as security',
  },
  {
    ...{ kind: 'GUARANTEES_FREE', name: 'Free guarantee capacity', shape: MONEY, page: '/customs/claims' },
    note: 'What can still be used of valid guarantees',
  },
  {
    ...{ kind: 'DRAWBACK', name: 'Drawback to receive', shape: MONEY, page: '/customs/claims?tab=DRAWBACK' },
    note: 'Entitlements and claims that are not paid out',
  },
  {
    ...{ kind: 'TAD', name: 'Temporary admission still open', shape: MONEY, page: '/customs/claims?tab=TAD' },
    note: 'Suspended amount of the import lines with goods left',
  },
  {
    ...{ kind: 'OVERDUE', name: 'Overdue obligations', shape: 'COUNT', page: '/customs/compliance' },
    note: 'Open points whose last day has passed',
  },
  {
    ...{ kind: 'PENALTIES', name: 'Customs penalties', shape: MONEY, page: '/customs/compliance', period: true },
    note: 'Violations entered in COMPLIANCE & DISPUTES',
  },
  {
    ...{ kind: 'AGREEMENT_SAVINGS', name: 'Duty saved by agreements', shape: MONEY, page: '/customs/origin' },
    ...{ period: true, note: 'The usual duty less the duty of the agreement' },
  },
  {
    ...{ kind: 'PORT_COSTS', name: 'Demurrage and storage', shape: MONEY, page: '/customs/landed-cost' },
    ...{ period: true, note: 'Demurrage, detention and storage entered as costs' },
  },
  {
    ...{ kind: 'VARIANCE', name: 'Assessment against the estimate', shape: 'PERCENT', page: '/customs/finance' },
    ...{ period: true, note: 'What customs assessed, above or below our estimate' },
  },
  {
    ...{ kind: 'BROKER', name: 'Performance of customs brokers', shape: 'PERCENT' },
    ...{ page: '/customs/reports?report=BROKER_AGE', period: true },
    note: 'Half for a release within three days of lodging, a quarter for no corrections, a quarter for no penalties.',
  },
]

const UNIT = { HOURS: 'hours', DAYS: 'days', PERCENT: '%' } as const
const digits = (n: number, least = 0) =>
  n.toLocaleString('en', { minimumFractionDigits: least, maximumFractionDigits: Math.max(least, 1) })
type Value = { value: string; unit: string }
/** The values of one figure, one for each currency without an approved rate; none = not available yet */
export function valuesOf(spec: Spec, rows: KeyFigure[]): Value[] {
  const own = rows.filter(r => r.kind === spec.kind)
  const counts = own.filter(r => !r.currency && spec.shape === 'COUNT').map(r => ({ value: digits(r.n), unit: '' }))
  const amounts = own.flatMap(r =>
    r.currency && r.amount !== null ? [{ value: digits(r.amount, 2), unit: r.currency }] : [],
  )
  if (spec.shape === 'COUNT' || spec.shape === 'MONEY') return [...counts, ...amounts]
  const unit = UNIT[spec.shape]
  return own.flatMap(r => (r.amount === null ? [] : [{ value: digits(r.amount), unit }]))
}
export const unknownOf = (spec: Spec, rows: KeyFigure[]) =>
  rows.filter(r => r.kind === spec.kind).reduce((sum, r) => sum + r.unknown, 0)

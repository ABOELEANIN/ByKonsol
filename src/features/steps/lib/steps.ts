// The words and the pages of the open steps. Which steps are open is worked out in the database (public.fn_open_steps).
import { DEADLINES } from '@/features/claims/parts'
import { STEPS } from '@/features/clearance/parts'

type Team = 'LOGISTICS' | 'CUSTOMS' | 'FINANCE' | 'FACTORY' | 'WAREHOUSE'
type Kind = 'STORE' | 'BACK' | 'FILE' | 'ITEM' | 'DAY' | 'CHECK' | 'PERMIT' | 'DRAWBACK' | 'REMIND'
type Row = {
  kind: Kind
  step: string
  team: Team
  ref: string | null
  detail: string | null
  page: string | null
  of: string | null
}
export type OpenStep = Row & { due: string | null }
export type DoneStep = Row & { at: string; by: string | null }
export type Steps = { open: OpenStep[]; done: DoneStep[]; permits: boolean }

// not from the page parts of another feature: the page of a shipment shows the steps on the server
const labelIn = (list: { value: string; label: string }[], code: string) =>
  list.find(o => o.value === code)?.label ?? code
export const TEAMS: { value: Team; label: string }[] = [
  { value: 'LOGISTICS', label: 'Logistics' },
  { value: 'CUSTOMS', label: 'Customs' },
  { value: 'WAREHOUSE', label: 'Warehouse' },
  { value: 'FINANCE', label: 'Finance' },
  { value: 'FACTORY', label: 'Factory' },
]
export const teamName = (team: Team) => labelIn(TEAMS, team)

const STORE: Record<string, string> = {
  UNLOAD: 'Unload the goods',
  LOAD: 'Load the goods',
  RECEIVE: 'Enter the GRN and the lot numbers',
  RELEASE: 'Release of the goods by customs',
}
const FILE: Record<string, string> = {
  ROUTE: 'Choose the route of the customs file',
  REVIEW: 'Legal review of the customs file',
  ZONE_PERMIT: 'Permit of the zone authority for this transaction',
}
const REMIND: Record<string, string> = {
  AUTHORIZE_IMPORT: 'Authorize the import before its booking',
  AUTHORIZE_AGAIN: 'Authorize the import again, because something changed',
  START_DECLARATION: 'Start the declaration',
  OPEN_AUTHORITY: 'Open the flow of the authority: customs cannot release these goods yet',
  ASK_AUTHORITY: 'Decide whether the authority has to inspect these goods',
  DECIDE_HS: 'Decide about the HS code that customs accepted',
  EXIT_EVIDENCE: 'Ask for the evidence that the goods left the country',
  SETTLE_TAD: 'Ask customs to settle goods under temporary admission',
  PLACE_GOODS: 'Enter the bonded warehouse of the goods',
  COUNT_DECISION: 'Enter the decision of customs about a difference',
  PLAN_TRANSIT: 'Plan the transit and its expected arrival',
  PAY_ASSESSMENT: 'Pay what customs assessed, and enter the receipt',
  USE_INVOICE: 'Take the new invoice into the customs value of the declaration',
  ENTER_COSTS: 'Enter the customs expenses of the released import in landed cost',
  TAKE_INTO_STOCK: 'Take the unloaded goods into stock on their declaration',
  RETURN_NOTE: 'Enter the credit or debit note of the returned goods',
  RETURN_SETTLE: 'Pay or set off the credit or debit note of the return',
}
const ONE: Partial<Record<Kind, string>> = {
  BACK: 'Correct the data that Customs sent back',
  CHECK: 'Data confirmed by Customs',
  DRAWBACK: 'Open the entitlement to drawback',
}
const PERMIT = { ENDED: 'Permit ended', ENTERED: 'Permit entered' }
const NAMES: Partial<Record<Kind, Record<string, string>>> = { STORE, FILE, REMIND, PERMIT, ITEM: STEPS }
/** What has to be done, or what was done */
export function stepName({ kind, step }: Pick<Row, 'kind' | 'step'>): string {
  if (kind === 'DAY') return labelIn(DEADLINES, step)
  return ONE[kind] ?? NAMES[kind]?.[step] ?? step
}

/** The page where a last day is dealt with; the others are on the control tower */
const DAY_PAGES: Record<string, string> = {
  CONTRACT: '/contracts',
  CLAIM: '/customs/claims',
  GUARANTEE: '/customs/claims',
  RENEWAL: '/customs/claims',
  RETURN: '/customs/claims',
  PROGRAMME: '/customs/claims',
  MACHINE: '/customs/claims',
  SOURCE: '/customs/claims',
  SUBCONTRACT: '/customs/claims?tab=TAD',
  CUSTODY: '/customs/custody',
  ACID: '/customs',
  AUTHORIZATION: '/customs/files?tab=PROFILE',
  LICENCE: '/customs/zones',
  ZONE_ENTRY: '/customs/zones',
  ZONE_APPROVAL: '/customs/zones',
  ZONE_OUTSIDE: '/customs/zones',
  EZ_LICENCE: '/customs/economic-zones',
  EZ_ENTRY: '/customs/economic-zones',
  EZ_APPROVAL: '/customs/economic-zones',
  EZ_OUTSIDE: '/customs/economic-zones',
  WAREHOUSE: '/customs/warehouses',
  TRANSIT: '/customs/transit',
  ABROAD: '/customs/temporary-exports',
  ORIGIN: '/customs/origin',
  ORIGIN_CHECK: '/customs/origin',
  QIZ: '/customs/qiz',
  AUTHORITY_MOVE: '/customs/authorities',
  AUTHORITY_APPEAL: '/customs/authorities',
  AUTHORITY_RETEST: '/customs/authorities',
  AUTHORITY_RETURN: '/customs/authorities',
  AUTHORITY_SAMPLES: '/customs/authorities',
  IDA_LICENCE: '/customs/ida',
  IDA_FOLLOW_UP: '/customs/ida',
  IDA_ANSWER: '/customs/ida',
  IDA_APPROVAL: '/customs/ida',
  YEAR_CLOSE: '/customs/yearly',
  PERIOD_CLOSE: '/customs/yearly',
  SETTLEMENT: '/customs/settlements',
  DEFERRAL: '/customs/obligations',
  COST_ADJUSTMENT: '/customs/cost-adjustments',
  MANDATE: '/customs/compliance?tab=MANDATES',
  ...{ DISPUTE: '/customs/compliance', FINDING: '/customs/compliance', ACTION: '/customs/compliance' },
}
export const dayPage = (kind: string) => DAY_PAGES[kind] ?? '/customs/control-tower'
/** The tab of the shipment where the data stands that Customs sent back, and where the release is entered */
const TABS: Record<string, string> = {
  ...{ INVOICE: 'INVOICES', PACKING: 'PACKING', TRANSPORT: 'SHIPPING' },
  ...{ ACID: 'BOOKING', UCRD: 'BOOKING', HS: 'ORDERS', RELEASE: 'DELIVERY' },
  ...{ AUTHORIZE_IMPORT: 'CST_READINESS', AUTHORIZE_AGAIN: 'CST_READINESS', DECIDE_HS: 'HS' },
}
const PAGES: Record<string, string> = {
  ...{ DRAWBACK: '/customs/claims?tab=DRAWBACK', TAD: '/customs/claims?tab=TAD', WAREHOUSE: '/warehouse' },
  ...{ BWH: '/customs/warehouses', TRN: '/customs/transit' },
  ...{ AUTHORITY: '/customs/authorities', COST: '/customs/landed-cost' },
}
/** Where the step is done; null when it is on this page */
export function stepPage({ page, of, step }: Pick<Row, 'page' | 'of' | 'step'>): string | null {
  if (page === 'FILE') return `/customs/files?file=${of}`
  if (page === 'SHIPMENT') return `/shipments/${of}?tab=${TABS[step] ?? 'OVERVIEW'}`
  if (step === 'COUNT_DECISION') return '/customs/warehouses?tab=COUNTS'
  if (page === 'TAX') return `/customs/finance?declaration=${of}`
  if (page === 'DECLARE') return `/customs?shipment=${of}`
  if (page === 'DAY' && of !== 'PERMIT') return dayPage(String(of))
  return PAGES[String(page)] ?? null
}

/** The open steps of one shipment; a part of its customs file has the number of the part behind the reference */
export const stepsOf = (steps: Steps | null, reference: string | null) =>
  (steps?.open ?? []).filter(s => !!reference && (s.ref === reference || !!s.ref?.startsWith(`${reference} / `)))
export const ofTeam = <T extends Row>(rows: T[], team: string) => (team ? rows.filter(r => r.team === team) : rows)
/** A day that has passed, or the nearest ones */
export const urgency = (due: string | null, today: string): 'late' | 'soon' | null => {
  if (!due) return null
  if (due < today) return 'late'
  return Date.parse(due) - Date.parse(today) <= 7 * 86_400_000 ? 'soon' : null
}

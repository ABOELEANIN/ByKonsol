// The words and the pages of the open steps. Which steps are open is worked out in the database (public.fn_open_steps).
import { DEADLINES } from '@/features/claims/parts'
import { STEPS } from '@/features/clearance/parts'

type Team = 'LOGISTICS' | 'CUSTOMS' | 'FINANCE' | 'FACTORY' | 'WAREHOUSE'
type Kind = 'STORE' | 'BACK' | 'FILE' | 'ITEM' | 'DAY' | 'CHECK' | 'PERMIT' | 'DRAWBACK'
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
/** What has to be done, or what was done */
export function stepName({ kind, step }: Pick<Row, 'kind' | 'step'>): string {
  if (kind === 'BACK') return 'Correct the data that Customs sent back'
  if (kind === 'CHECK') return 'Data confirmed by Customs'
  if (kind === 'DRAWBACK') return 'Open the entitlement to drawback'
  if (kind === 'PERMIT') return step === 'ENDED' ? 'Permit ended' : 'Permit entered'
  if (kind === 'DAY') return labelIn(DEADLINES, step)
  return { STORE, FILE, ITEM: STEPS }[kind][step] ?? step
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
  CUSTODY: '/customs/custody',
  ACID: '/customs',
  AUTHORIZATION: '/customs/files?tab=PROFILE',
  LICENCE: '/customs/zones',
  ORIGIN: '/customs/origin',
  QIZ: '/customs/origin',
  IDA_LICENCE: '/customs/ida',
  IDA_FOLLOW_UP: '/customs/ida',
  IDA_ANSWER: '/customs/ida',
  IDA_APPROVAL: '/customs/ida',
  YEAR_CLOSE: '/customs/yearly',
  PERIOD_CLOSE: '/customs/yearly',
  SETTLEMENT: '/customs/settlements',
  DEFERRAL: '/customs/obligations',
  COST_ADJUSTMENT: '/customs/cost-adjustments',
}
/** The tab of the shipment where the data stands that Customs sent back, and where the release is entered */
const TABS: Record<string, string> = {
  ...{ INVOICE: 'INVOICES', PACKING: 'PACKING', TRANSPORT: 'SHIPPING' },
  ...{ ACID: 'BOOKING', UCRD: 'BOOKING', HS: 'ORDERS', RELEASE: 'DELIVERY' },
}
/** Where the step is done; null when it is on this page */
export function stepPage({ page, of, step }: Pick<Row, 'page' | 'of' | 'step'>): string | null {
  if (page === 'FILE') return `/customs/files?file=${of}`
  if (page === 'SHIPMENT') return `/shipments/${of}?tab=${TABS[step] ?? 'OVERVIEW'}`
  if (page === 'DRAWBACK') return '/customs/claims?tab=DRAWBACK'
  if (page === 'WAREHOUSE') return '/warehouse'
  if (page === 'DAY' && of !== 'PERMIT') return DAY_PAGES[of ?? ''] ?? '/customs/control-tower'
  return null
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

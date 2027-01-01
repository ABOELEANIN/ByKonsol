// The eight statuses of a shipment, side by side (docs/adr/0096): their standard names and colours. What the Portal Super Admin sets for
// everyone and the own statuses are in the database (ops.status_value). The logistics values are those of My MAP (statuses.ts).
import { STANDARD_LOOK } from './statuses'

export const AREAS: Record<string, string> = {
  COMMERCIAL: 'COMMERCIAL',
  LOGISTICS: 'LOGISTICS',
  CUSTOMS: 'CUSTOMS',
  REGULATORY: 'REGULATORY',
  FINANCIAL: 'FINANCIAL',
  DELIVERY: 'DELIVERY',
  LIABILITY: 'CUSTOMS LIABILITY',
  RECONCILIATION: 'RECONCILIATION',
  GOEIC: 'GOEIC',
  NTRA: 'NTRA',
}

const [GREY, BLUE, AMBER, GREEN, RED] = ['#94A3B8', '#129AF1', '#F59E0B', '#22C55E', '#EF4444']
type Look = { label: string; color: string }
const look = (color: string, values: Record<string, string>): Record<string, Look> =>
  Object.fromEntries(Object.entries(values).map(([code, label]) => [code, { label, color }]))

export const STANDARD_VALUES: Record<string, Look> = {
  ...look(GREY, {
    COM_CONFIRMED: 'Confirmed',
    CUS_NOT_STARTED: 'Not started',
    REG_NOT_NEEDED: 'Not needed',
    FIN_NOT_ASSESSED: 'Not assessed',
    FIN_NOTHING_DUE: 'Nothing due',
    DEL_AWAITING_RELEASE: 'Awaiting release',
    LIA_NONE: 'None',
    REC_NOT_NEEDED: 'Not needed',
    REC_NOT_YET_DUE: 'Not yet due',
    GOE_TO_REQUEST: 'To be requested',
    GOE_GONE: 'Re-exported or destroyed',
    GOE_NOT_NEEDED: 'Not needed',
    NTR_TO_REQUEST: 'To be requested',
    NTR_NOT_NEEDED: 'Not needed',
  }),
  ...look(BLUE, {
    COM_PARTLY_SHIPPED: 'Partly shipped',
    CUS_PREPARING: 'In preparation',
    CUS_READY: 'Ready',
    CUS_SUBMITTED: 'Submitted',
    CUS_REGISTERED: 'Registered',
    CUS_ASSESSED: 'Assessed',
    CUS_PARTLY_RELEASED: 'Partly released',
    FIN_GUARANTEE: 'Covered by guarantee',
    DEL_READY: 'Ready for delivery',
    DEL_ON_THE_WAY: 'On the way',
    LIA_PARTLY_DISCHARGED: 'Partly discharged',
    REC_PARTLY_ALLOCATED: 'Partially allocated',
    REC_ALLOCATED: 'Fully allocated',
    REC_READY: 'Ready for submission',
    REC_SUBMITTED: 'Submitted',
    REC_UNDER_REVIEW: 'Under authority review',
    REC_PARTLY_APPROVED: 'Partially approved',
    GOE_REQUESTED: 'Requested',
    GOE_VISUAL: 'Visual inspection',
    GOE_SAMPLES: 'Samples taken',
    GOE_LAB: 'In the laboratory',
    NTR_REQUESTED: 'Requested',
    NTR_REVIEW: 'Technical review',
    NTR_SAMPLES: 'Samples taken',
  }),
  ...look(AMBER, {
    CUS_INSPECTION: 'Under inspection',
    REG_PENDING: 'Pending',
    FIN_DUTIES_PENDING: 'Duties pending payment',
    FIN_SUSPENDED: 'Suspended',
    LIA_OPEN: 'Open',
    REC_OPEN: 'Open',
    REC_DOCUMENTS: 'Pending supporting documents',
    REC_INFO_REQUESTED: 'Additional information requested',
    REC_GUARANTEE_RELEASE: 'Pending guarantee release',
    REC_REFUND: 'Pending refund',
    GOE_RETURNED: 'Returned for completion',
    GOE_CUSTODY: 'Under custody',
    GOE_APPEAL: 'Re-test or appeal',
    NTR_RETURNED: 'Returned for completion',
  }),
  ...look(GREEN, {
    COM_SHIPPED: 'Shipped in full',
    CUS_RELEASED: 'Released',
    REG_APPROVED: 'Approved',
    FIN_PAID: 'Paid',
    DEL_DELIVERED: 'Delivered',
    DEL_RECEIVED: 'Received',
    LIA_DISCHARGED: 'Discharged',
    REC_APPROVED: 'Approved',
    REC_DISCHARGED: 'Fully discharged',
    REC_CLOSED: 'Closed',
    GOE_CONFORMING: 'Conforming',
    NTR_APPROVED: 'Approved for release',
  }),
  ...look(RED, {
    COM_CANCELLED: 'Cancelled',
    CUS_ON_HOLD: 'On hold',
    REG_REFUSED: 'Refused',
    REG_EXPIRED: 'Expired',
    LIA_OVERDUE: 'Overdue',
    REC_REJECTED: 'Rejected',
    GOE_REFUSED: 'Refused',
    NTR_PAPERS_MISSING: 'Papers missing',
    NTR_REFUSED: 'Refused',
  }),
}

/** One row of public.fn_shipment_statuses_of */
export type StatusOf = {
  area: string
  code: string
  name?: string
  color?: string
  /** Of several declarations, orders or lines the one furthest behind, and how many stand there */
  n?: number
  of?: number
  /** The authorities a regulatory status is about */
  who?: string
  /** The flow of an authority that is furthest behind */
  flow?: { authority: string; code: string; name?: string }
  /** An own status of the Portal Super Admin whose event is recorded */
  own?: { name: string; color?: string }
}
const NO_LOOK = { label: '', color: GREY }
const standard = (code: string) => STANDARD_VALUES[code] ?? STANDARD_LOOK[code] ?? { ...NO_LOOK, label: code }

/** "1 of 3" when not every declaration, order or line stands there */
const partOf = ({ n = 0, of = 1 }: StatusOf) => (of > 1 ? { n, of } : null)
/** What a status shows: the own one with the one of the app below it */
export function shownAs(s: StatusOf) {
  const { label, color } = standard(s.code)
  const app = { label: s.name ?? label, color: s.color ?? color }
  const flow = s.flow && { authority: s.flow.authority, label: s.flow.name ?? standard(s.flow.code).label }
  const rest = { part: partOf(s), who: s.who, flow }
  if (!s.own) return { ...app, ...rest, below: null }
  return { ...rest, label: s.own.name, color: s.own.color ?? app.color, below: app.label }
}

const EARLY = ['CUS_NOT_STARTED', 'CUS_PREPARING', 'CUS_READY']
const LATER = ['FIN_SUSPENDED', 'FIN_GUARANTEE']
/** The tab where the work behind a status is done */
export function tabOf({ area, code }: Pick<StatusOf, 'area' | 'code'>): string {
  if (area === 'CUSTOMS') return EARLY.includes(code) ? 'CST_READINESS' : 'DECLARATIONS'
  if (area === 'FINANCIAL') return LATER.includes(code) ? 'OBLIGATIONS' : 'ASSESSMENT'
  const tabs: Record<string, string> = {
    COMMERCIAL: 'ORDERS',
    LOGISTICS: 'TRACKING',
    REGULATORY: 'APPROVALS',
    DELIVERY: 'DELIVERY',
  }
  return tabs[area] ?? 'OBLIGATIONS'
}

/** One row of public.fn_status_values; a new one has no code yet */
export type StatusValue = {
  code?: string
  area: string
  name: string | null
  color: string | null
  own: boolean
  after: string | null
  event: string | null
}
export const standardOf = (v: StatusValue): Look => (v.code ? standard(v.code) : NO_LOOK)
export const newValue = (area: string): StatusValue => ({
  ...{ area, name: '', color: null, own: true, after: null, event: null },
})
/** An own status needs its name, its place and its event; the database has the same rules (public.fn_status_values_save) */
export const incomplete = (list: StatusValue[]) => list.some(v => v.own && !(v.name?.trim() && v.after && v.event))
/** A name or colour that is the standard is not kept, so the standard can still change */
export const valuesToKeep = (list: StatusValue[]): StatusValue[] =>
  list.map(v => {
    const { label, color } = standardOf(v)
    const name = v.name?.trim() || null
    return {
      ...v,
      name: !v.own && name === label ? null : name,
      color: v.color?.toUpperCase() === color ? null : v.color,
    }
  })

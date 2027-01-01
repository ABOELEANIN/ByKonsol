// The figures of the control tower as the database gives them, in the order in which they are shown.
import { DEADLINES } from '@/features/claims/parts'
import type { ReportPart } from '@/features/documents/print'
import { labelIn } from '@/features/industrial/parts'

export type Figure = { area: string; kind: string; currency: string; amount: number | null; unknown: number }
export type Count = { area: string; kind: string; n: number; late: number }
export type Port = {
  role: 'POF' | 'POL' | 'POD'
  direction: 'IMPORT' | 'EXPORT'
  code: string
  name: string | null
  declarations: number
  cleared: number
  clearing_days: number | null
  dwell: number
  dwell_days: number | null
  fees: Record<string, number> | null
}
export type Day = { kind: string; what: string; due: string; days_left: number }
/** What stands without its industrial approval: an import without the IDA, an order without the ICA. One says nothing about the other. */
export type Missing = {
  kind: 'NO_IDA' | 'NO_ICA'
  what: string
  item_code: string | null
  day: string
  qty: number | null
  uom: string | null
}
export type Home = {
  as_of: string
  on: Record<string, boolean>
  money: Figure[]
  counts: Count[]
  ports: Port[]
  missing: Missing[]
  days: Day[]
}

type Kind = { kind: string; label: string }
type Area = { area: string; title: string; page: string; kinds: Kind[] }
const kinds = (list: [string, string][]): Kind[] => list.map(([kind, label]) => ({ kind, label }))
export const AREAS: Area[] = [
  {
    ...{ area: 'OBLIGATIONS', title: 'CUSTOMS OBLIGATIONS', page: '/customs/obligations' },
    kinds: kinds([
      ['PAID_DUTY', 'Duty paid'],
      ['PAID_VAT', 'VAT paid'],
      ['SUSPENDED_DUTY', 'Duty suspended'],
      ['SUSPENDED_VAT', 'VAT suspended'],
      ['OUTSTANDING', 'Still to pay'],
    ]),
  },
  {
    ...{ area: 'GUARANTEES', title: 'GUARANTEES', page: '/customs/claims' },
    kinds: kinds([
      ['FACILITIES', 'All guarantees'],
      ['IN_USE', 'In use'],
      ['FREE', 'Free'],
      ['UNSECURED', 'Suspended without enough guarantee'],
    ]),
  },
  {
    ...{ area: 'RECOVERY', title: 'DUTY THAT COMES BACK', page: '/customs/claims' },
    kinds: kinds([
      ['DRW_ENTITLED', 'Drawback proven by exports'],
      ['DRW_OPEN', 'Drawback approved, not received'],
      ['DRW_RECEIVED', 'Drawback received'],
      ['FNL_CLAIMED', 'Claimed for refused goods'],
      ['FNL_RECEIVED', 'Received for refused goods'],
    ]),
  },
  {
    ...{ area: 'INDUSTRIAL', title: 'INDUSTRIAL COMPLIANCE', page: '/customs/ica' },
    kinds: kinds([
      ['LICENCES', 'Industrial licences and registers'],
      ['IMPORT_APPROVALS', 'Import approvals'],
      ['CAPACITY_OVER', 'Lines over their approved capacity'],
      ['LOCAL_CONTENT', 'Local content approved'],
      ['ICA_ACCEPTED', 'Consumption accepted (ICA)'],
      ['ICA_WAITING', 'Consumption that waits for the ICA'],
      ['ICA_DISPUTES', 'Open disputes with the ICA'],
    ]),
  },
  {
    ...{ area: 'SETTLEMENTS', title: 'CUSTOMS SETTLEMENTS', page: '/customs/settlements' },
    kinds: kinds([
      ['ESTIMATED_DUTY', 'Duty, estimated'],
      ['MONTHLY_CHARGE', 'Monthly charge'],
      ['VAT_ON_CHARGE', 'VAT on the monthly charge'],
      ['ASSESSED', 'Assessed by customs'],
      ['PAID', 'Paid'],
      ['TO_PAY', 'Still to pay'],
      ['OPEN_SETTLEMENTS', 'Open settlements'],
    ]),
  },
  {
    ...{ area: 'LANDED_COST', title: 'LANDED COST ADJUSTMENTS', page: '/customs/cost-adjustments' },
    kinds: kinds([
      ['FIRST_COST', 'First landed cost'],
      ['ADDED_TO_COST', 'Added to the cost'],
      ['IN_STOCK', 'Part of it still in stock'],
      ['EXPENSE', 'Booked as expense'],
      ['FINANCE_TO_ANSWER', 'Finance has to answer'],
    ]),
  },
  {
    ...{ area: 'SUPPORT', title: 'EXPORT SUPPORT', page: '/customs/claims' },
    kinds: kinds([
      ['EDF_ESTIMATED', 'Estimated, not approved by us'],
      ['EDF_READY', 'Approved by us, not sent'],
      ['EDF_SUBMITTED', 'Sent'],
      ['EDF_APPROVED', 'Approved by the authority'],
      ['EDF_REFUSED', 'Refused'],
      ['EDF_RECOGNISED', 'Recognised by Finance'],
      ['EDF_RECEIVED', 'Money received'],
      ['EDF_OUTSTANDING', 'Approved, not received'],
    ]),
  },
  {
    ...{ area: 'TRADE', title: 'TRADE QUALIFICATION', page: '/customs/origin' },
    kinds: kinds([
      ['PROOFS', 'Proofs of origin'],
      ['PROOFS_DRAFT', 'Proofs of origin not confirmed yet'],
    ]),
  },
  {
    ...{ area: 'TRADE', title: 'QUALIFIED ZONES', page: '/customs/qiz' },
    kinds: kinds([
      ['QIZ_AT_RISK', 'Qualified zone periods at risk'],
      ['QIZ_NO_EVIDENCE', 'Content without valid evidence'],
    ]),
  },
]

export type Line = {
  key: string
  label: string
  /** An amount has its currency; a count has none */
  currency: string | null
  value: number | null
  /** How many records have no amount yet */
  unknown: number
  late: number
}
/** What an area has to show: each amount by itself, then what is counted. Nothing is added up. */
export function linesOf(home: Pick<Home, 'money' | 'counts'>, a: Area): Line[] {
  return a.kinds.flatMap(({ kind, label }) => {
    const mine = (x: { area: string; kind: string }) => x.area === a.area && x.kind === kind
    const amounts = home.money.filter(mine).map(m => ({
      ...{ key: `${kind}${m.currency}`, label, currency: m.currency, value: m.amount, unknown: m.unknown, late: 0 },
    }))
    const counted = home.counts.filter(mine).map(c => ({
      ...{ key: kind, label, currency: null, value: c.n, unknown: 0, late: c.late },
    }))
    return [...amounts, ...counted]
  })
}

export const ROLES = {
  POF: 'PORTS OF FILING',
  POL: 'PORTS OF LOADING',
  POD: 'PORTS OF DISCHARGE',
} as const
export const roles = ['POF', 'POL', 'POD'] as const
export const dayKind = (kind: string) => labelIn(DEADLINES, kind)
export const direction = (d: Port['direction']) => (d === 'IMPORT' ? 'Import' : 'Export')
export const feesOf = (p: Port) => Object.entries(p.fees ?? {}).map(([currency, amount]) => ({ currency, amount }))

export const MISSING = {
  NO_IDA: 'Import without an import approval (IDA)',
  NO_ICA: 'Production without accepted consumption (ICA)',
} as const

export const REPORT_TITLE = 'Customs control tower'
/** The whole page as a report */
export const report = (home: Home): ReportPart[] => [
  ...AREAS.map(a => ({
    title: a.title,
    heads: ['Figure', 'Value', 'Currency', 'Without an amount', 'Late'],
    rows: linesOf(home, a).map(l => [{ say: [l.label] }, l.value, l.currency, l.unknown || null, l.late || null]),
  })).filter(p => p.rows.length),
  ...roles
    .map(r => ({
      title: ROLES[r],
      heads: ['Port', 'Code', 'Direction', 'Declarations', 'Days to release', 'Days in the port', 'Fees'],
      rows: home.ports
        .filter(p => p.role === r)
        .map(p => [
          ...[p.name, p.code, { say: [direction(p.direction)] }, p.declarations, p.clearing_days, p.dwell_days],
          feesOf(p)
            .map(f => `${f.amount} ${f.currency}`)
            .join(', '),
        ]),
    }))
    .filter(p => p.rows.length),
  {
    title: 'WITHOUT APPROVAL',
    heads: ['Day', 'Kind', 'Reference', 'Goods', 'Quantity', 'Unit'],
    rows: home.missing.map(x => [x.day, { say: [MISSING[x.kind]] }, x.what, x.item_code, x.qty, x.uom]),
  },
  {
    title: 'LAST DAYS',
    heads: ['Day', 'Kind', 'Reference', 'Days left'],
    rows: home.days.map(d => [d.due, { say: [dayKind(d.kind)] }, d.what, d.days_left]),
  },
]

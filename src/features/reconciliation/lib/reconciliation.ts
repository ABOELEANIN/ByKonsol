// The eleven reconciliations, their fifteen statuses and the pages that do the work (docs/adr/0110).
import type { FieldSpec, Values } from '@/features/customs/fields'
import { add } from '@/shared/lib/exact'
import { todayIso } from '@/shared/lib/format'

type N = number | null
type Text = string | null
export type Row = {
  code: string
  part: string
  ref: string
  item: Text
  status: string
  quantity: N
  uom: Text
  amount: N
  currency: Text
  due: Text
  /** Lines that differ or are not counted yet */
  n: N
  of: string
}
export type Statement = {
  id: string
  guarantee: string
  on: string
  used: number
  ours: number
  reference: string
  note: Text
  by: Text
}
export type Home = { may: boolean; today: string; on: string[]; rows: Row[]; statements: Statement[] }

/** In the order of the plan. The code of the books is FIN in the database and CFN on the screen. */
export const NAMES: Record<string, { code: string; name: string; page: string }> = {
  TAD: { code: 'TAD', name: 'Temporary admission', page: '/customs/claims?tab=TAD' },
  DRW: { code: 'DRW', name: 'Drawback', page: '/customs/claims?tab=DRAWBACK' },
  TMP: { code: 'TMP', name: 'Temporary release', page: '/customs/claims' },
  FZN: { code: 'FZN', name: 'Free zones', page: '/customs/zones' },
  EZN: { code: 'EZN', name: 'Economic zones', page: '/customs/economic-zones' },
  BWH: { code: 'BWH', name: 'Bonded warehouses', page: '/customs/warehouses' },
  TRN: { code: 'TRN', name: 'Transit', page: '/customs/transit' },
  QIZ: { code: 'QIZ', name: 'Qualified zones', page: '/customs/qiz' },
  GUA: { code: 'GUA', name: 'Guarantees', page: '/customs/claims' },
  FIN: { code: 'CFN', name: 'Customs amounts and the books', page: '/customs/books' },
  BOM: { code: 'BOM', name: 'Production orders', page: '/customs/yearly' },
}
export const pageOf = ({ code, part, of }: Pick<Row, 'code' | 'part' | 'of'>) => {
  if (part === 'SETTLEMENT') return '/customs/settlements'
  if (part === 'COUNT') return '/customs/warehouses?tab=COUNTS'
  if (part === 'LINE' && code === 'TMP') return `/customs/finance?declaration=${of}`
  return NAMES[code].page
}
export const PARTS: Record<string, string> = {
  ...{ LINE: 'Import line', PERIOD: 'Period', COUNT: 'Stock count', SETTLEMENT: 'Settlement with customs' },
  ...{ RIGHT: 'Right to drawback', CLAIM: 'Claim', MACHINE: 'Machine', TRANSIT: 'Transit' },
  ...{ GUARANTEE: 'Guarantee', BOOKS: 'Landed cost adjustment', ORDER: 'Production order' },
}
export const STATUSES: Record<string, string> = {
  ...{ OPEN: 'Open', PART_ALLOCATED: 'Partially allocated', ALLOCATED: 'Fully allocated' },
  ...{ DOCUMENTS: 'Pending supporting documents', READY: 'Ready for submission', SUBMITTED: 'Submitted' },
  ...{ UNDER_REVIEW: 'Under authority review', INFO_REQUESTED: 'Additional information requested' },
  ...{ PART_APPROVED: 'Partially approved', APPROVED: 'Approved', REJECTED: 'Rejected' },
  ...{ GUARANTEE_RELEASE: 'Pending guarantee release', REFUND: 'Pending refund' },
  ...{ DISCHARGED: 'Fully discharged', CLOSED: 'Closed' },
}
export const isClosed = (status: string) => status === 'CLOSED' || status === 'DISCHARGED'

const digits = (n: number, least: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: least, maximumFractionDigits: least || 4 })
export const money = (n: N, currency: Text) => (n === null ? '' : `${digits(n, 2)} ${currency ?? ''}`.trim())
export const many = (n: N, uom: Text) => (n === null ? '' : `${digits(n, 0)} ${uom ?? ''}`.trim())
/** One sum for each unit or currency; different ones are never added up */
const sums = (rows: Row[], value: 'quantity' | 'amount', unit: 'uom' | 'currency', as: typeof money) => {
  const known = rows.filter(r => r[value])
  return [...new Set(known.map(r => r[unit]))].map(u =>
    as(Number(add(known.filter(r => r[unit] === u).map(r => r[value] ?? 0))), u),
  )
}
export type Summary = {
  code: string
  open: number
  closed: number
  late: number
  quantities: string[]
  amounts: string[]
  due: Text
  statuses: { status: string; n: number }[]
}
export const summaryOf = (code: string, all: Row[], today: string): Summary => {
  const rows = all.filter(r => r.code === code)
  const open = rows.filter(r => !isClosed(r.status))
  const days = open.flatMap(r => r.due ?? []).sort()
  const counted = Object.keys(STATUSES).map(status => ({ status, n: open.filter(r => r.status === status).length }))
  return {
    ...{ code, open: open.length, closed: rows.length - open.length, due: days[0] ?? null },
    late: days.filter(d => d < today).length,
    quantities: sums(open, 'quantity', 'uom', many),
    amounts: sums(open, 'amount', 'currency', money),
    statuses: counted.filter(s => s.n > 0),
  }
}

export const statementForm = (r: Row): Values => ({
  ...{ id: crypto.randomUUID(), guarantee: r.of, name: r.ref, on: todayIso(), used: '', reference: '', note: '' },
})
export const STATEMENT_FIELDS: FieldSpec[] = [
  { key: 'on', label: 'DAY', kind: 'day', required: true },
  { key: 'used', label: 'USED, AS THE BANK SAYS', kind: 'number', required: true },
  { key: 'reference', label: 'NUMBER OF THE PAPER', required: true },
  { key: 'note', label: 'NOTE', max: 2000 },
]

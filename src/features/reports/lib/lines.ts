// The report ORDER LINES: every order line that is on a shipment, with the version of its order, its declarations and what is held.
import type { Json } from '@/infra/supabase/database.types'
import { whyOf } from '@/features/shipments/goods'

type S = string | null
type N = number | null
export type OrderLine = {
  id: string
  kind: 'PO' | 'SO'
  order_id: string
  order_no: string
  line_no: number
  item_code: S
  description: S
  uom: S
  ordered: N
  approved: N
  allocated: N
  version: N
  revision: S
  version_status: S
  approved_on: S
  older: boolean
  shipment_id: string
  shipment: string
  status: string
  day: string
  quantity: number
  gone: number
  held: number
  why: S
  declared: number
  filed: number
  declarations: { id: string; no: S; line: number; status: string; quantity: number; filed: number; version: N }[]
  currency: S
  worth: N
}
export type Answer = {
  all: number
  held: number
  not_declared: number
  held_worth: { kind: 'PO' | 'SO'; currency: string; amount: number }[]
  rows: OrderLine[]
}
export type Filter = Record<
  'q' | 'kind' | 'held' | 'declared' | 'version' | 'from' | 'to' | 'shipment' | 'declaration',
  string
>
export const NO_FILTER: Filter = {
  ...{ q: '', kind: '', held: '', declared: '', version: '' },
  ...{ from: '', to: '', shipment: '', declaration: '' },
}
/** Lines on one page of the screen, and the most that one file takes */
export const PAGE = 100
export const FILE_MOST = 5000

/** What the database is asked for: only the filters that are set */
export const asked = (f: Filter, start: number, size: number): Json => ({
  ...Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim())),
  start,
  size,
})

export const KINDS = [
  { value: 'PO', label: 'Purchase order' },
  { value: 'SO', label: 'Sales order' },
]
export const HELD = [
  { value: 'HELD', label: 'Held' },
  { value: 'FREE', label: 'Not held' },
]
export const DECLARED = [
  { value: 'NONE', label: 'Not on a declaration' },
  { value: 'PART', label: 'A part is on a declaration' },
  { value: 'FULL', label: 'All of it is on a declaration' },
  { value: 'MORE', label: 'More is declared than shipped' },
]
export const VERSIONS = [
  { value: 'CURRENT', label: 'Declared under the version that counts' },
  { value: 'OLDER', label: 'Declared under an older version' },
]
export const kindName = (kind: string) => KINDS.find(k => k.value === kind)?.label ?? kind

/** The declaration lines of a line in one text: number, line and quantity */
export const declaredAs = (l: OrderLine) =>
  l.declarations.map(d => `${d.no ?? '—'} / ${d.line}: ${d.quantity}`).join(', ')

/** The list as a file, one row for each shipment line */
export const linesFile = (rows: OrderLine[]) =>
  rows.map(l => ({
    ...{ KIND: kindName(l.kind), ORDER: l.order_no, LINE: l.line_no, GOODS: l.item_code, NAME: l.description },
    ...{ UNIT: l.uom, ORDERED: l.ordered, APPROVED: l.approved, VERSION: l.version, 'APPROVED ON': l.approved_on },
    ...{ SHIPMENT: l.shipment, DAY: l.day, 'ON THE SHIPMENT': l.quantity, HELD: l.held, WHY: l.why && whyOf(l.why) },
    ...{ DECLARED: l.declared, 'SENT TO CUSTOMS': l.filed, DECLARATIONS: declaredAs(l) },
    ...{ WORTH: l.worth, CURRENCY: l.currency },
  }))

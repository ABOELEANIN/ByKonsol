// Where the goods of a declaration line come from (cst.declaration_source): the lines of the shipment with their approved
// orders, a refused lot that may go back, or goods in customs custody. The database decides; this only fills in the form.
import type { Dec, Line, Num, Source } from './customs'

// public.fn_declaration_choices
type OrderChoice = {
  id: string
  shipment_id: string
  shipment: string
  here: boolean
  order_no: string
  line_no: number
  revision_id: number | null
  version: number
  item_code: string | null
  description: string | null
  uom: string
  on_shipment: number
  held: number
  why: string | null
  released: number
  filed: number
  drafts: number
  left: number
}
type RefusedChoice = {
  id: string
  case_no: string
  item_code: string
  lot_no: string
  uom: string
  original: number
  permission: string | null
  import_no: string | null
  import_line: number
  order_no: string | null
  why: 'NOT_FINAL' | 'NO_PERMISSION' | null
  filed: number
  drafts: number
  left: number
}
type CustodyChoice = {
  id: string
  import_no: string | null
  import_line: number
  item_code: string
  uom: string
  lot_no: string | null
  original: number
  filed: number
  left: number
}
export type Choices = {
  needed: boolean
  lines: OrderChoice[]
  refused: RefusedChoice[]
  custody: CustodyChoice[]
  /** The containers of the shipment */
  containers?: string[]
}

type Key = 'shipment_line_id' | 'rejection_id' | 'import_line_id'
/** One line of the grid, whatever it is that the goods come from */
export type Choice = {
  key: Key
  id: string
  /** The words before the name: an order, a refusal, an import */
  what: string
  name: string
  shipment: { id: string; name: string } | null
  code: string | null
  description: string | null
  uom: string
  all: number
  held: number
  why: string | null
  filed: number
  drafts: number
  left: number
  revision: number | null
}

export const rowsOfChoices = (c: Choices): Choice[] => [
  ...c.lines.map(l => ({
    ...{
      key: 'shipment_line_id' as const,
      id: l.id,
      what: 'Order',
      name: `${l.order_no} / ${l.line_no} · v${l.version}`,
    },
    ...{ shipment: { id: l.shipment_id, name: l.shipment }, code: l.item_code, description: l.description, uom: l.uom },
    ...{ all: l.on_shipment, held: l.held, why: l.why, filed: l.filed, drafts: l.drafts, left: l.left },
    revision: l.revision_id,
  })),
  ...c.refused.map(q => ({
    ...{ key: 'rejection_id' as const, id: q.id, what: 'Refused goods' },
    name: [q.case_no, q.lot_no, `${q.import_no ?? ''} / ${q.import_line}`, q.order_no].filter(Boolean).join(' · '),
    ...{ shipment: null, code: q.item_code, description: null, uom: q.uom, all: q.original, held: 0, why: q.why },
    ...{ filed: q.filed, drafts: q.drafts, left: q.left, revision: null },
  })),
  ...c.custody.map(y => ({
    ...{ key: 'import_line_id' as const, id: y.id, what: 'In customs custody' },
    name: [`${y.import_no ?? ''} / ${y.import_line}`, y.lot_no].filter(Boolean).join(' · '),
    ...{ shipment: null, code: y.item_code, description: null, uom: y.uom, all: y.original, held: 0, why: null },
    ...{ filed: y.filed, drafts: 0, left: y.left, revision: null },
  })),
]

const norm = (code: string | null | undefined) => (code ?? '').trim().toUpperCase()
/** The rows that can belong to this line: the same goods, or all of them while nobody has said which goods it is */
export const fitting = (l: Line, rows: Choice[]) => rows.filter(r => !l.item_code || norm(r.code) === norm(l.item_code))

export const takenOf = (l: Line, r: Choice): Num => l.sources?.find(s => s[r.key] === r.id)?.qty ?? ''

/** Exact enough for four places after the point, and never 0.30000000000000004 */
const sum = (all: Source[]) => Number(all.reduce((n, s) => n + (Number(s.qty) || 0), 0).toFixed(4))

/** How much of this line comes from one row. The line then holds the sum, and learns its goods from the first row. */
export function take(d: Dec, i: number, r: Choice, qty: string): Dec {
  return {
    ...d,
    lines: d.lines.map((l, n) => {
      if (n !== i) return l
      const others = (l.sources ?? []).filter(s => s[r.key] !== r.id)
      const now: Source[] = qty === '' ? others : [...others, { [r.key]: r.id, qty, revision_id: r.revision }]
      return {
        ...l,
        sources: now,
        quantity: now.length ? sum(now) : l.quantity,
        item_code: l.item_code || r.code || undefined,
        description: l.description || r.description || undefined,
        uom: l.uom || r.uom,
      }
    }),
  }
}

/** A line with one source keeps the two quantities the same; with several, the person says which one changes */
export function follow(l: Line): Line {
  const only = l.sources?.length === 1 ? l.sources[0] : undefined
  if (!only || only.qty === l.quantity) return l
  return { ...l, sources: [{ ...only, qty: l.quantity ?? '' }] }
}

/** What is said about the line in one word: nothing yet, all of it, or the difference */
export function sourced(l: Line): 'NONE' | 'ALL' | 'DIFFERS' {
  if (!l.sources?.length) return 'NONE'
  return sum(l.sources) === Number(l.quantity) ? 'ALL' : 'DIFFERS'
}

export const WHY_NOT: Record<string, string> = {
  NOT_FINAL: 'Not refused for good yet',
  NO_PERMISSION: 'No permission to return the goods yet',
}

export const isAtCustoms = (d: Dec) => !['DRAFT', 'CANCELLED'].includes(d.before?.status || 'DRAFT')

const keys = new WeakMap<Dec, string>()
/** The same form sent twice carries the same key, so that a second click is no second declaration */
export function keyed(d: Dec): Dec & { request_key: string } {
  const key = keys.get(d) ?? crypto.randomUUID()
  keys.set(d, key)
  return { ...d, request_key: key }
}

// public.fn_declaration_differences
export type DifferenceRow = {
  why: string
  declaration_id: string | null
  declaration_no: string | null
  direction: string
  declaration_line: number | null
  shipment_id: string | null
  shipment: string | null
  order_no: string | null
  line_no: number | null
  item_code: string | null
  uom: string | null
  declared: number | null
  on_shipment: number | null
  difference: number | null
}
export type Differences = { needed: boolean; before: Record<string, number>; rows: DifferenceRow[] }
export const DIFFERENCE: Record<string, string> = {
  BEFORE_MATCHED: 'Filed earlier: its source was taken off',
  BEFORE_AMBIGUOUS: 'Filed earlier: several lines of the shipment fit',
  BEFORE_MISSING: 'Filed earlier: no line of an order fits',
  BEFORE_TOO_MUCH: 'Filed earlier: more than the shipment has',
  BEFORE_NO_CODE: 'Filed earlier: the line names no goods',
  BEFORE_RETURN: 'Filed earlier: goods that went back',
  MORE_THAN_SHIPPED: 'More is declared than the shipment has',
  HELD_AFTER_FILING: 'The order was held or cut after filing',
  NOT_DECLARED: 'The shipment is finished, and not all of it is declared',
  RETURN_NOT_LEFT: 'Declared for the way back, and not left yet',
}

// public.fn_goods_chain
export type ChainRow = {
  order_no: string | null
  order_line: number | null
  version: number | null
  shipment_id: string | null
  shipment: string | null
  on_shipment: number | null
  declaration_no: string | null
  direction: string
  status: string
  declaration_line: number
  item_code: string | null
  declared: number
  declared_uom: string | null
  quantity: number
  uom: string
  factor: number
  filed: number
  case_no: string | null
  permission: string | null
  lots: { lot_no: string; qty: number; received_on: string }[] | null
  history: { at: string; kind: string; before: number; after: number; by: string | null }[] | null
}

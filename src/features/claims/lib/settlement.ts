// Temporary admission until customs released it (docs/adr/0101): quantities of each import line, settlement applications, goods with a subcontractor.
import type { FieldSpec, Values } from '@/features/customs/fields'
import { todayIso } from '@/shared/lib/format'
import type { Paper } from '@/shared/lib/papers'
import type { Opt } from '@/features/industrial/parts'
import { lotKey } from './returns'

export type OpenLine = {
  line_id: string
  declaration_no: string | null
  line_no: number
  item_code: string
  description: string | null
  uom: string | null
  received: number
  stock: number
  /** The part of the stock that is with a subcontractor */
  outside: number
  /** Worked out from the exports and their bills of material */
  used: number
  /** What the letter of the Industrial Control Authority accepts of it */
  letter: number
  submitted: number
  approved: number
  /** Sold in the country with duty paid, or left in another way */
  released: number
  open: number
  last_day: string | null
}
export type Goods = { item_code: string; qty: number; uom: string | null }
export type SettleExport = {
  declaration_id: string
  declaration_no: string | null
  released_on: string | null
  ready: number
  submitted: number
  settled: number
  why: 'LETTER' | 'CONSUMPTION' | 'NOT_RELEASED' | null
  goods: Goods[] | null
}
export type ApplicationLine = {
  id: number
  export_no: string | null
  import_no: string | null
  line_no: number
  item_code: string
  lot_no: string
  product: string
  qty: number
  approved: number | null
  reason: string | null
}
type Status = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REFUSED' | 'WITHDRAWN'
export type Application = {
  id: string
  status: Status
  application_no: string | null
  submitted_on: string | null
  paper_kind: string | null
  paper_no: string | null
  decided_on: string | null
  statement_no: string | null
  reason: string | null
  note: string | null
  by: string | null
  papers: Paper[]
  exports: { id: string; declaration_no: string | null }[] | null
  lines: ApplicationLine[]
}
type Lot = { item_code: string; lot_no: string }
export type Outside = Lot & {
  subcontractor_uid: string
  subcontractor: string
  outside: number
  due_on: string | null
  uom: string | null
}
export type Move = Lot & {
  id: number
  kind: 'OUT' | 'BACK'
  subcontractor: string
  qty: number
  moved_on: string
  paper_no: string
  due_on: string | null
  came_as: string | null
  note: string | null
  undone_why: string | null
  by: string | null
}
export type SettlementHome = {
  organization: string
  may: boolean
  may_close: boolean
  today: string
  lines: OpenLine[]
  exports: SettleExport[]
  applications: Application[]
  lots: (Lot & { here: number; uom: string | null })[]
  outside: Outside[]
  moves: Move[]
}

export const APPLICATION_STATUSES: Opt[] = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'SUBMITTED', label: 'Waits for customs' },
  { value: 'APPROVED', label: 'Released by customs' },
  { value: 'REFUSED', label: 'Refused' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
]
export const CUSTOMS_PAPERS: Opt[] = [
  { value: 'RELEASE_LETTER', label: 'Customs release letter' },
  { value: 'SETTLEMENT_REPORT', label: 'Settlement report with the guarantee statement' },
]
export const SETTLEMENT_PAPERS: Opt[] = [
  { value: 'LETTER', label: 'Customs release letter' },
  { value: 'DECISION', label: 'Settlement report with the guarantee statement' },
  { value: 'APPLICATION', label: 'Application' },
  { value: 'CALCULATION', label: 'Calculation' },
  { value: 'OTHER', label: 'Other' },
]
export const CAME_AS: Opt[] = [
  { value: 'MATERIAL', label: 'The same material' },
  { value: 'PRODUCT', label: 'Worked into goods' },
  { value: 'WASTE', label: 'Waste' },
]
const STANDS: Record<string, string> = {
  LETTER: 'Waits for the letter of the Industrial Control Authority',
  CONSUMPTION: 'The export consumption is not saved for all goods of the export declaration',
  NOT_RELEASED: 'Customs has not released the export declaration',
}
/** Why an export cannot go into an application now; empty when it can */
export const exportWhy = (e: Pick<SettleExport, 'why' | 'ready' | 'submitted'>) => {
  if (e.why) return STANDS[e.why]
  if (e.ready > 0) return ''
  return e.submitted > 0 ? 'Waits for customs' : 'More was used than the letter accepts'
}
/** Exports that no draft has yet; the ones of this application stay its choice */
export const canChoose = (h: SettlementHome, mine: string[] = []) => {
  const drafts = h.applications.filter(a => a.status === 'DRAFT').flatMap(a => (a.exports ?? []).map(e => e.id))
  return h.exports.filter(e => mine.includes(e.declaration_id) || (!exportWhy(e) && !drafts.includes(e.declaration_id)))
}

/** The window of an application: which step, and what is typed */
export type Draft = { id: string; note: string; exports: string[] }
export const newDraft = (a?: Application): Draft => ({
  ...{ id: a?.id ?? '', note: a?.note ?? '' },
  exports: (a?.exports ?? []).map(e => e.id),
})
export const submitForm = (a: Application): Values => ({ id: a.id, action: 'SUBMIT', no: '', on: todayIso() })
export const SUBMIT_FIELDS: FieldSpec[] = [
  { key: 'no', label: 'NUMBER OF THE APPLICATION', required: true, max: 100 },
  { key: 'on', label: 'DAY', kind: 'day', required: true },
]
export const releaseForm = (a: Application): Values => ({
  ...{ id: a.id, action: 'APPROVE', paper_kind: 'RELEASE_LETTER', no: '', on: todayIso() },
  ...Object.fromEntries(a.lines.map(l => [`q${l.id}`, String(l.qty)])),
})
export const RELEASE_FIELDS: FieldSpec[] = [
  { key: 'paper_kind', label: 'PAPER OF CUSTOMS', kind: 'choice', required: true, options: CUSTOMS_PAPERS },
  { key: 'no', label: 'NUMBER OF THE PAPER', required: true, max: 100 },
  { key: 'on', label: 'DAY OF THE PAPER', kind: 'day', required: true },
  {
    ...{ key: 'statement_no', label: 'NUMBER OF THE GUARANTEE STATEMENT', required: true, max: 100 },
    when: v => v.paper_kind === 'SETTLEMENT_REPORT',
  },
]
/** Customs released less than was asked: then the reason belongs to it */
export const isLess = (l: ApplicationLine, v: Values) => Number(v[`q${l.id}`]) < l.qty
/** What the database takes: the paper, and each line with its quantity and its reason */
export const releaseToSave = (a: Application, v: Values) => ({
  ...{ id: a.id, action: v.action, paper_kind: v.paper_kind, no: v.no, on: v.on, statement_no: v.statement_no ?? '' },
  lines: a.lines.map(l => ({ id: l.id, approved: v[`q${l.id}`] ?? '', reason: v[`r${l.id}`] ?? '' })),
})

/** One row per line, as the application goes to customs */
export const applicationFile = (a: Application) =>
  a.lines.map(l => ({
    ...{ APPLICATION: a.application_no, EXPORT: l.export_no, IMPORT: l.import_no, LINE: l.line_no },
    ...{ MATERIAL: l.item_code, LOT: l.lot_no, PRODUCT: l.product, QUANTITY: l.qty },
    ...{ RELEASED: l.approved, REASON: l.reason },
  }))

// ---------- goods with a subcontractor ----------
export const newMove = (kind: Move['kind']): Values => ({ kind, goods: '', moved_on: todayIso(), came_as: 'PRODUCT' })
const outsideKey = (o: Outside) => JSON.stringify([o.item_code, o.lot_no, o.subcontractor_uid])
const amount = (n: number, uom: string | null) => `${Number(n)} ${uom ?? ''}`.trim()
export const moveFields = (h: SettlementHome, kind: string): FieldSpec[] => [
  {
    ...{ key: 'goods', label: 'GOODS', kind: 'choice', required: true, none: 'Choose' },
    options:
      kind === 'OUT'
        ? h.lots.map(l => ({ value: lotKey(l), label: `${l.item_code} · ${l.lot_no} · ${amount(l.here, l.uom)}` }))
        : h.outside.map(o => ({
            value: outsideKey(o),
            label: `${o.item_code} · ${o.lot_no} · ${o.subcontractor} · ${amount(o.outside, o.uom)}`,
          })),
  },
  { key: 'qty', label: 'QUANTITY', kind: 'number', required: true },
  { key: 'moved_on', label: 'DAY', kind: 'day', required: true },
  { key: 'paper_no', label: 'NUMBER OF THE PAPER', required: true, max: 100 },
  { key: 'due_on', label: 'BACK BY', kind: 'day', required: true, when: v => v.kind === 'OUT' },
  {
    key: 'came_as',
    label: 'CAME BACK AS',
    kind: 'choice',
    required: true,
    options: CAME_AS,
    when: v => v.kind === 'BACK',
  },
  { key: 'note', label: 'NOTE', max: 2000 },
]
/** The chosen goods say their lot, and on the way back also the subcontractor */
export function moveToSave(v: Values): Values {
  const { goods, ...rest } = v
  const [item_code = '', lot_no = '', back = ''] = goods ? (JSON.parse(goods) as string[]) : []
  return { ...rest, item_code, lot_no, subcontractor_uid: v.kind === 'BACK' ? back : (v.subcontractor_uid ?? '') }
}

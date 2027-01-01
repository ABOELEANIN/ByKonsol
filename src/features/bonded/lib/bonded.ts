// Bonded warehouses as the database gives them (docs/adr/0102), and the forms that change them.
import type { FieldSpec, Values } from '@/features/customs/fields'
import type { Opt } from '@/features/industrial/parts'
import { minus } from '@/shared/lib/exact'
import { todayIso } from '@/shared/lib/format'
import type { Paper } from '@/shared/lib/papers'

type WarehouseKind = 'PUBLIC' | 'PRIVATE'
export type Warehouse = {
  id: string
  name: string
  kind: WarehouseKind
  run_by: string | null
  address: string | null
  customs_office: string | null
  licence_no: string
  licence_until: string | null
  guarantee_id: string | null
  guarantee_no: string | null
  guarantee_until: string | null
  note: string | null
  ended_on: string | null
  ended_why: string | null
  papers: Paper[]
}
export type Stay = {
  id: number
  warehouse: string
  spot: string | null
  since: string
  paper_no: string | null
  note: string | null
  by: string | null
}
export type Goods = {
  id: number
  file_id: string
  shipment: string
  description: string
  item_code: string | null
  hs_code: string | null
  marks: string | null
  uom: string
  quantity: number
  /** What is still in the warehouse today */
  held: number
  on_the_way: number
  released: boolean
  last_day: string | null
  warehouse_id: string | null
  spot: string | null
  since: string | null
  /** The warehouse they came from, when another customs file took them over */
  from: string | null
  stays: Stay[]
}
export type CountLine = {
  id: number
  lot_id: number | null
  shipment: string | null
  item_code: string | null
  description: string
  uom: string
  book: number | null
  found: number | null
  reason: string | null
  decision: string | null
  decision_ref: string | null
  decided_on: string | null
}
export type Count = {
  id: string
  warehouse_id: string
  warehouse: string
  counted_on: string
  note: string | null
  closed_at: string | null
  by: string | null
  papers: Paper[]
  lines: CountLine[]
}
export type Home = {
  organization: string
  on: boolean
  may: boolean
  may_decide: boolean
  today: string
  units: string[]
  warehouses: Warehouse[]
  guarantees: { id: string; guarantee_no: string }[]
  goods: Goods[]
  counts: Count[]
}

/** Public ones are run by public companies and private ones by private companies, both under the supervision of customs */
export const KINDS: Opt[] = [
  { value: 'PUBLIC', label: 'Public warehouse' },
  { value: 'PRIVATE', label: 'Private warehouse' },
]
export const DECISIONS: Opt[] = [
  { value: 'DUTY', label: 'Duty and taxes paid for the missing goods' },
  { value: 'ENTERED', label: 'Entered with a declaration of its own' },
  { value: 'SENT_AWAY', label: 'Sent out of the country' },
  { value: 'ACCEPTED', label: 'Customs accepts the difference' },
]
export const PAPERS: Opt[] = [
  { value: 'DECISION', label: 'Document of the authority' },
  { value: 'INSPECTION', label: 'Inspection report' },
  { value: 'LETTER', label: 'Letter of the authority' },
  { value: 'OTHER', label: 'Other' },
]

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const WAREHOUSE = ['name', 'kind', 'run_by', 'address', 'customs_office', 'licence_no', 'licence_until'] as const
const REST = ['guarantee_id', 'note', 'ended_on', 'ended_why'] as const
export const warehouseForm = (w?: Warehouse): Values => ({
  ...Object.fromEntries([...WAREHOUSE, ...REST].map(k => [k, text(w?.[k])])),
  ...(w ? { id: w.id } : { kind: 'PUBLIC' }),
})
export const warehouseFields = (h: Home): FieldSpec[] => [
  { key: 'name', label: 'NAME', required: true },
  { key: 'kind', label: 'PUBLIC OR PRIVATE', kind: 'choice', required: true, options: KINDS },
  { key: 'run_by', label: 'COMPANY THAT RUNS IT' },
  { key: 'address', label: 'ADDRESS', max: 500 },
  { key: 'licence_no', label: 'NUMBER OF THE LICENCE', required: true, max: 100 },
  { key: 'licence_until', label: 'LICENCE ENDS ON', kind: 'day' },
  {
    ...{ key: 'guarantee_id', label: 'GUARANTEE', kind: 'choice', none: 'No guarantee' },
    options: h.guarantees.map(g => ({ value: g.id, label: g.guarantee_no })),
  },
  { key: 'note', label: 'NOTE', max: 2000 },
  { key: 'ended_on', label: 'NOT IN USE SINCE', kind: 'day', when: v => !!v.id },
  { key: 'ended_why', label: 'WHY IT IS NOT IN USE', max: 2000, when: v => !!v.ended_on },
]
/** A day that was taken out takes its reason with it */
export const warehouseToSave = (v: Values): Values => (v.ended_on ? v : { ...v, ended_why: '' })

const inUse = (h: Home) => h.warehouses.filter(w => !w.ended_on)
const choices = (h: Home): Opt[] => inUse(h).map(w => ({ value: w.id, label: w.name }))
export const placeForm = (g: Goods, h: Home): Values => ({
  ...{ lot: String(g.id), warehouse_id: g.warehouse_id ?? (inUse(h).length === 1 ? (inUse(h)[0]?.id ?? '') : '') },
  ...{ spot: g.spot ?? '', since: h.today, paper_no: '', note: '' },
})
/** Goods that change the warehouse need the paper of customs; another place in the same one needs none */
export const isTransfer = (g: Goods, v: Values) => !!g.warehouse_id && v.warehouse_id !== g.warehouse_id
export const placeFields = (g: Goods, h: Home): FieldSpec[] => [
  { key: 'warehouse_id', label: 'WAREHOUSE', kind: 'choice', required: true, options: choices(h) },
  { key: 'spot', label: 'PLACE IN THE WAREHOUSE', hint: 'Rack, row or area' },
  { key: 'since', label: 'DAY', kind: 'day', required: true },
  {
    key: 'paper_no',
    label: 'PAPER OF CUSTOMS FOR THE TRANSFER',
    max: 100,
    required: true,
    when: v => isTransfer(g, v),
  },
  { key: 'note', label: 'NOTE', max: 1000 },
]

/** In the books of a warehouse: how many kinds of goods lie there, and how many wait for a place */
export const inside = (h: Home, warehouse: string) => h.goods.filter(g => g.warehouse_id === warehouse && g.held > 0)
export const waiting = (h: Home) => h.goods.filter(g => !g.warehouse_id && g.released && g.held > 0)
/** What is still there stands first */
export const inOrder = (goods: Goods[]) => [...goods.filter(g => g.held > 0), ...goods.filter(g => g.held <= 0)]
export const isOver = (day: string | null, today: string) => !!day && day < today

export const newCount = (h: Home): Values => ({
  warehouse_id: inUse(h).length === 1 ? (inUse(h)[0]?.id ?? '') : '',
  counted_on: todayIso(),
  note: '',
})
export const newCountFields = (h: Home): FieldSpec[] => [
  { key: 'warehouse_id', label: 'WAREHOUSE', kind: 'choice', required: true, options: choices(h) },
  { key: 'counted_on', label: 'DAY OF THE COUNT', kind: 'day', required: true },
  { key: 'note', label: 'NOTE', max: 2000 },
]

/** The sheet of an open count as it is typed */
export type Typed = { found: string; reason: string }
export type Extra = Typed & { description: string; uom: string }
export type Sheet = { count: Count; typed: Record<number, Typed>; extra: Extra[] }
const typedOf = (n: CountLine): Typed => ({ found: text(n.found), reason: n.reason ?? '' })
export const sheetOf = (count: Count): Sheet => ({
  count,
  typed: Object.fromEntries(count.lines.filter(n => n.lot_id).map(n => [n.id, typedOf(n)])),
  extra: count.lines.filter(n => !n.lot_id).map(n => ({ ...typedOf(n), description: n.description, uom: n.uom })),
})
export const newExtra: Extra = { description: '', uom: '', found: '', reason: '' }
export const sheetToSave = ({ count, typed, extra }: Sheet, action: 'SAVE' | 'CLOSE') => ({
  ...{ id: count.id, action, extra },
  lines: Object.entries(typed).map(([id, t]) => ({ id: Number(id), ...t })),
})
/** What was found less what the books say; empty while nothing was entered */
export const gapOf = (book: number | null, found: number | string | null) =>
  found === null || found === '' ? null : minus(Number(found), [book ?? 0], 6)
export const openGaps = (c: Count) =>
  c.closed_at ? c.lines.filter(n => gapOf(n.book, n.found) !== 0 && !n.decision).length : 0

export const decideForm = (n: CountLine, today: string): Values => ({
  ...{ line: String(n.id), decision: '', decided_on: today, reference: '' },
})
/** Missing goods are paid for or accepted; goods that nobody declared are entered, sent away or accepted */
export const decideFields = (n: CountLine): FieldSpec[] => {
  const fits = (gapOf(n.book, n.found) ?? 0) < 0 ? ['DUTY', 'ACCEPTED'] : ['ENTERED', 'SENT_AWAY', 'ACCEPTED']
  return [
    {
      ...{ key: 'decision', label: 'DECISION OF CUSTOMS', kind: 'choice', required: true },
      options: DECISIONS.filter(d => fits.includes(d.value)),
    },
    { key: 'decided_on', label: 'DAY', kind: 'day', required: true },
    { key: 'reference', label: 'NUMBER OR PAPER THAT PROVES IT', required: true },
  ]
}

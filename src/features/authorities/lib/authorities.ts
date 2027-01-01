// Inspections and approvals of an import by an authority: one flow for each authority, with its own statuses (docs/adr/0107).
import type { FieldSpec, Values } from '@/features/customs/fields'
import { STANDARD_VALUES } from '@/features/my-map/statuses'

export type Status = { code: string; meaning: string; needs: string[]; name: string | null; color: string | null }
export type Authority = { code: string; name: string; statuses: Status[] }
export type FlowLine = {
  id: string
  item: string | null
  name: string | null
  hs: string | null
  quantity: number
  of: number
  uom: string | null
  missing: string[]
  model: string | null
  on_invoice: boolean | null
  numbers: number
  wants_numbers: boolean
}
export type Step = {
  id: number
  status: string
  on: string
  reference: string | null
  paper: string | null
  laboratory: string | null
  samples: number | null
  place: string | null
  note: string | null
  by: string | null
  back_why: string | null
}
export type Flow = {
  id: string
  shipment_id: string
  shipment: string
  authority: string
  status: string
  meaning: string
  custody: boolean
  on: string
  name: string | null
  color: string | null
  own: string | null
  arrived_on: string | null
  samples_back_on: string | null
  back_on: string | null
  lines: FlowLine[]
  steps: Step[]
  days: { kind: string; due: string }[]
}
/** Goods that no flow covers yet. PART: the rule means only some goods of the code, so nothing waits. */
export type Open = {
  shipment_id: string
  shipment: string
  line_id: string
  item: string | null
  name: string | null
  hs: string
  quantity: number
  left_over: number
  uom: string | null
  authority: string
  why: 'ITEM' | 'LIST' | 'PART'
  basis: string | null
  goods: string | null
}
export type Exempt = {
  id: string
  item: string
  authority: string
  reason: string
  paper: string
  until: string | null
  late: boolean | null
}
export type Home = {
  may: boolean
  super: boolean
  authorities: Authority[]
  cases: Flow[]
  open: Open[]
  exempt: Exempt[]
}
export type Scope = {
  id: string
  authority: string
  hs: string
  whole: boolean
  numbers: boolean
  basis: string
  goods: string
  from: string | null
  to: string | null
  source: string | null
}

const OVER = ['CLEAR', 'GONE', 'NOT_NEEDED']
export const isOver = (meaning: string) => OVER.includes(meaning)
/** The name and colour of a status: what the Portal Super Admin chose, else those of the app */
export function lookOf(s: { status: string; name: string | null; color: string | null }) {
  const standard = STANDARD_VALUES[s.status]
  return { label: s.name ?? standard?.label ?? s.status, color: s.color ?? standard?.color ?? '#94A3B8' }
}
export const WHY: Record<Open['why'], string> = {
  ITEM: 'Marked on the item',
  LIST: 'All goods of this HS code',
  PART: 'Only some goods of this HS code',
}
export const PAPERS: Record<string, string> = {
  TYPE_APPROVAL: 'The type approval of this model is missing',
  IMPORT_PERMIT: 'The import permit is missing',
}
export const DAYS: Record<string, string> = {
  MOVE: 'Goods under custody have to reach the warehouse',
  APPEAL: 'Last day to appeal',
  RETEST: 'Last day to ask for a new test',
  RETURN: 'Refused goods have to be back in the customs area',
  SAMPLES: 'Last day to collect the samples',
}

/** The statuses a person can choose next; the database checks the same */
export function nextOf(flow: Flow, all: Authority[]): Status[] {
  const statuses = all.find(a => a.code === flow.authority)?.statuses ?? []
  const was = (meaning: string) =>
    flow.steps.some(s => !s.back_why && statuses.find(x => x.code === s.status)?.meaning === meaning)
  const fits = (m: string) => {
    if (isOver(flow.meaning) || m === 'START') return false
    if (m === 'WAIT' || (m === 'NOT_NEEDED' && flow.meaning !== 'REFUSED')) return true
    if (m === 'APPEAL' || m === 'GONE') return was('REFUSED')
    return flow.meaning !== 'REFUSED' && was('WAIT')
  }
  return statuses.filter(s => s.code !== flow.status && fits(s.meaning))
}

const ALL: Record<string, FieldSpec> = {
  reference: { key: 'reference', label: 'NUMBER' },
  paper: { key: 'paper', label: 'PAPER' },
  laboratory: { key: 'laboratory', label: 'LABORATORY' },
  samples: { key: 'samples', label: 'SAMPLES', kind: 'number' },
  place: { key: 'place', label: 'WAREHOUSE' },
  note: { key: 'note', label: 'NOTE OR REASON', max: 1000 },
}
const ALWAYS = ['reference', 'note']
/** What is asked with a status: what it needs, and always a place for its number and a note */
export const stepFields = (chosen: Status | undefined): FieldSpec[] => [
  { key: 'on', label: 'DAY', kind: 'day', required: true },
  ...Object.keys(ALL)
    .filter(key => ALWAYS.includes(key) || chosen?.needs.includes(key))
    .map(key => ({ ...ALL[key], required: chosen?.needs.includes(key) })),
]
export const daysOf = (f: Flow): Values => ({
  case: f.id,
  arrived_on: f.arrived_on ?? '',
  samples_back_on: f.samples_back_on ?? '',
  back_on: f.back_on ?? '',
})
/** Only the days that can have happened in this flow */
export const dayFields = (f: Flow): FieldSpec[] => {
  const samples = f.steps.some(s => !s.back_why && s.samples !== null)
  return [
    ...(f.custody ? [{ key: 'arrived_on', label: 'GOODS REACHED THE WAREHOUSE', kind: 'day' } as const] : []),
    ...(f.custody && f.arrived_on
      ? [{ key: 'back_on', label: 'GOODS BACK IN THE CUSTOMS AREA', kind: 'day' } as const]
      : []),
    ...(samples ? [{ key: 'samples_back_on', label: 'SAMPLES COLLECTED', kind: 'day' } as const] : []),
  ]
}

const choices = (all: Authority[]) => all.map(a => ({ value: a.code, label: a.code }))
export const exemptForm = (all: Authority[]): Values => ({
  ...{ item: '', authority: all[0]?.code ?? '', reason: '', paper: '', until: '' },
})
export const exemptFields = (all: Authority[]): FieldSpec[] => [
  { key: 'item', label: 'GOODS', kind: 'goods', required: true },
  { key: 'authority', label: 'AUTHORITY', kind: 'choice', required: true, options: choices(all) },
  { key: 'reason', label: 'REASON', required: true, max: 1000, hint: 'Input of our own factory' },
  { key: 'paper', label: 'PAPER', required: true },
  { key: 'until', label: 'VALID UNTIL', kind: 'day' },
]
const NEW_SCOPE = {
  id: '',
  hs: '',
  whole: 'true',
  numbers: 'false',
  basis: '',
  goods: '',
  source: '',
  from: '',
  to: '',
}
/** A rule of the list as a form, or an empty one */
export const scopeForm = (all: Authority[], s?: Scope): Values =>
  s
    ? Object.fromEntries(Object.entries(s).map(([key, value]) => [key, String(value ?? '')]))
    : { ...NEW_SCOPE, authority: all[0]?.code ?? '' }
export const scopeFields = (all: Authority[]): FieldSpec[] => [
  { key: 'authority', label: 'AUTHORITY', kind: 'choice', required: true, options: choices(all) },
  { key: 'hs', label: 'HS CODE BEGINS WITH', required: true, max: 14 },
  { key: 'goods', label: 'GOODS THAT THE RULE MEANS', required: true, max: 500 },
  { key: 'basis', label: 'RULE', required: true, hint: 'Annex and item' },
  { key: 'source', label: 'SOURCE', max: 500 },
  { key: 'from', label: 'FIRST DAY', kind: 'day' },
  { key: 'to', label: 'LAST DAY', kind: 'day' },
  { key: 'whole', label: 'All goods of this HS code wait for the authority', kind: 'tick' },
  { key: 'numbers', label: 'The authority wants the IMEI number of every device', kind: 'tick' },
]

/** How many days an authority gives (cst.authority_day); `food` = for food, where that is different */
export type DayRule = { authority: string; kind: string; days: number; food: number | null; source: string }
export const ruleForm = (r: DayRule): Values => ({ ...r, days: String(r.days), food: String(r.food ?? '') })
export const RULE_FIELDS: FieldSpec[] = [
  { key: 'days', label: 'DAYS', kind: 'number', required: true },
  { key: 'food', label: 'DAYS FOR FOOD', kind: 'number', hint: 'Only when it is different' },
  { key: 'source', label: 'SOURCE', required: true, max: 500 },
]

/** Open goods by shipment and authority: one press opens one flow for all of them */
export type Group = {
  key: string
  shipment_id: string
  shipment: string
  authority: string
  part: boolean
  rows: Open[]
}
export function groupsOf(open: Open[]): Group[] {
  const groups = new Map<string, Group>()
  for (const o of open) {
    const part = o.why === 'PART'
    const key = [o.shipment_id, o.authority, part].join('|')
    const { shipment_id, shipment, authority } = o
    const g = groups.get(key) ?? { key, shipment_id, shipment, authority, part, rows: [] }
    g.rows.push(o)
    groups.set(key, g)
  }
  return [...groups.values()]
}
export type Start = { id: string; shipment: string; authority: string; rows: Open[]; quantities: Values }
export const startForm = (g: Group): Start => ({
  ...{ id: crypto.randomUUID(), shipment: g.shipment_id, authority: g.authority, rows: g.rows },
  quantities: Object.fromEntries(g.rows.map(r => [r.line_id, String(r.left_over)])),
})
export const startToSave = ({ id, shipment, authority, quantities }: Start) => ({
  ...{ id, shipment, authority },
  lines: Object.entries(quantities).map(([line, quantity]) => ({ id: line, quantity })),
})

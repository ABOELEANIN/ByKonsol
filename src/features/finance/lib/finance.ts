// Customs finance: estimate, broker, customs and payment side by side for every tax of a declaration (docs/adr/0108).
import type { FieldSpec, Values } from '@/features/customs/fields'
import { TAXES, VALUE_METHODS } from '@/features/customs/names'
import { add, minus } from '@/shared/lib/exact'
import { todayIso } from '@/shared/lib/format'

type N = number | null
type Text = string | null
export type Row = {
  id: string
  no: Text
  shipment_id: Text
  shipment: Text
  status: string
  regime: string
  currency: string
  on: Text
  assessed: boolean
} & Record<'estimate' | 'broker' | 'customs' | 'paid' | 'suspended' | 'recoverable' | 'variance', N>
export type Decision = {
  id: string
  item: string
  name: Text
  hs: string
  rule: number
  made_by: string
  reason: string
  evidence: string
  on: string
  until: Text
  by: Text
  state: 'DRAFT' | 'APPROVED' | 'EXPIRED' | 'ENDED'
  ended_why: Text
  /** Other HS codes that the profile of the item or a draft declaration still has */
  other: string[] | null
}
export type Home = { may: boolean; may_approve: boolean; super: boolean; rows: Row[]; decisions: Decision[] }

type Paper = { base: N; rate: N; on: string; reference: Text }
export type Tax = {
  tax: string
  estimate: N
  broker: N
  customs: N
  paid: N
  base: N
  rate: N
  broker_row: Paper | null
  customs_row: Paper | null
}
export type Remedy = { kind: string; rate: number; whole: boolean; goods: string; decision: string }
export type Line = {
  id: string
  line: number
  item: Text
  name: Text
  hs: string
  origin: Text
  value: number
  remedies: Remedy[]
  taxes: Tax[]
}
export type Part = { kind: string; amount: number; paper: Text }
export type Value = {
  id: string
  line: string
  line_no: number
  item: Text
  name: Text
  method: number
  method_why: Text
  note: Text
  currency: string
  declared: number
  total: number
  parts: Part[]
}
export type Payment = {
  id: string
  receipt: string
  on: Text
  currency: string
  amount: N
  by: Text
  undone_why: Text
}
type Said = Record<string, unknown>
export type Version = {
  no: number
  at: string
  by: Text
  paper: Text
  reason: Text
  said: Said & { lines: Said[] }
}
export type File = {
  id: string
  no: Text
  status: string
  regime: string
  currency: string
  value_currency: string
  fx: N
  shipment_id: Text
  shipment: Text
  tariff: Text
  suspended: boolean
  whole_value: Text
  lines: Line[]
  values: Value[]
  payments: Payment[]
  versions: Version[]
}
export type Rules = {
  remedies: {
    id: string
    kind: string
    hs: string
    origin: Text
    rate: number
    whole: boolean
    goods: string
    decision: string
    source: Text
    from: string
    to: Text
  }[]
  versions: { id: string; name: string; source: Text; from: string; note: Text }[]
}

export const money = (n: N | undefined) =>
  n === null || n === undefined
    ? '—'
    : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const choices = (words: Record<string, string>) => Object.entries(words).map(([value, label]) => ({ value, label }))
export const TAX_CHOICES = choices(TAXES)

// ---------- figures ----------
export type Stage = 'BROKER' | 'CUSTOMS'
export type FigureRow = { line: string; name: string; tax: string; base: string; rate: string; amount: string }
export type Figures = { declaration: string; stage: Stage; on: string; reference: string; rows: FigureRow[] }
const said = (x: unknown) => (x === null || x === undefined ? '' : String(x))
export const nameOfLine = (l: Line) => [l.line, l.item ?? l.name].filter(Boolean).join(' · ')
/** Every tax that is known already, ready to be overwritten with the paper of the broker or of customs */
export function figuresForm(f: File, stage: Stage): Figures {
  const key = stage === 'BROKER' ? 'broker' : 'customs'
  const paper = f.lines.flatMap(l => l.taxes).find(t => t[`${key}_row`])?.[`${key}_row`]
  const rows = f.lines.flatMap(l =>
    l.taxes.map(t => {
      const own = t[`${key}_row`]
      return {
        ...{ line: l.id, name: nameOfLine(l), tax: t.tax },
        ...{ base: said(own?.base), rate: said(own ? own.rate : t.rate), amount: said(t[key]) },
      }
    }),
  )
  return { declaration: f.id, stage, on: paper?.on ?? todayIso(), reference: paper?.reference ?? '', rows }
}
/** One more tax for every line that does not have it yet */
export const withTax = (rows: FigureRow[], lines: Line[], tax: string): FigureRow[] => [
  ...rows,
  ...lines
    .filter(l => !rows.some(r => r.line === l.id && r.tax === tax))
    .map(l => ({ line: l.id, name: nameOfLine(l), tax, base: '', rate: '', amount: '' })),
]

export type PayRow = { line: string; name: string; tax: string; left: N; amount: string }
export type Pay = { id: string; declaration: string; receipt: string; on: string; rows: PayRow[] }
/** What customs assessed and is not paid yet stands in the form already */
export const payForm = (f: File): Pay => ({
  ...{ id: crypto.randomUUID(), declaration: f.id, receipt: '', on: todayIso() },
  rows: f.lines.flatMap(l =>
    l.taxes.map(t => {
      const left = t.customs === null ? null : Math.max(0, Number(minus(t.customs, [t.paid ?? 0])))
      return { line: l.id, name: nameOfLine(l), tax: t.tax, left, amount: left ? String(left) : '' }
    }),
  ),
})
/** The sum of one figure over all lines; empty while nobody entered any */
export const sumOf = (lines: Line[], key: 'estimate' | 'broker' | 'customs' | 'paid'): N => {
  const known = lines.flatMap(l => l.taxes.map(t => t[key])).filter(x => x !== null)
  return known.length ? Number(add(known)) : null
}
/** The estimate against what was paid, or against what customs assessed while nothing is paid */
export const varianceOf = (t: Pick<Tax, 'estimate' | 'customs' | 'paid'>): N => {
  const now = t.paid ?? t.customs
  return now === null ? null : Number(minus(now, [t.estimate ?? 0]))
}

// ---------- the customs value of a line ----------
export const PARTS: Record<string, string> = {
  ...{ PRICE: 'Price of the goods', FREIGHT: 'Freight', INSURANCE: 'Insurance', PACKING: 'Packing' },
  ...{ ASSISTS: 'Goods and services we supplied', ROYALTIES: 'Royalties', COMMISSIONS: 'Commissions' },
  ...{ OTHER_ADDITION: 'Other additions', DISCOUNT: 'Discounts', OTHER_DEDUCTION: 'Other deductions' },
}
export const isDeduction = (kind: string) => ['DISCOUNT', 'OTHER_DEDUCTION'].includes(kind)
export type PartForm = { kind: string; amount: string; paper: string }
export type ValueForm = { id: string; line: string; name: string; values: Values; parts: PartForm[] }
export function valueForm(l: Line, v?: Value): ValueForm {
  const parts = Object.keys(PARTS).map(kind => {
    const own = v?.parts.find(p => p.kind === kind)
    return { kind, amount: own ? String(own.amount) : '', paper: own?.paper ?? '' }
  })
  if (!v) parts[0].amount = String(l.value)
  const values = { method: String(v?.method ?? 1), method_why: v?.method_why ?? '', note: v?.note ?? '', use: 'false' }
  return { id: v?.id ?? crypto.randomUUID(), line: l.id, name: nameOfLine(l), values, parts }
}
export const valueTotal = (parts: PartForm[]) => {
  const of = (less: boolean) => parts.filter(p => p.amount && isDeduction(p.kind) === less).map(p => p.amount)
  return Number(minus(add(of(false)), of(true)))
}
export const VALUE_FIELDS: FieldSpec[] = [
  { key: 'method', label: 'METHOD', kind: 'choice', required: true, options: choices(VALUE_METHODS) },
  { key: 'method_why', label: 'WHY NOT THE METHODS BEFORE', required: true, max: 1000, when: v => +v.method > 1 },
  { key: 'note', label: 'NOTE', max: 1000 },
  { key: 'use', label: 'Use this as the customs value of the line', kind: 'tick' },
]

// ---------- decisions about HS codes ----------
export const GENERAL_RULES: Record<string, string> = {
  1: 'Rule 1: headings and notes',
  2: 'Rule 2: incomplete goods, mixtures',
  3: 'Rule 3: more than one heading fits',
  4: 'Rule 4: most similar goods',
  5: 'Rule 5: cases and packing',
  6: 'Rule 6: subheadings',
}
export const MADE_BY: Record<string, string> = {
  ...{ OWN: 'Our customs team', BROKER: 'Customs broker', CUSTOMS: 'Customs', RULING: 'Advance ruling of customs' },
}
export const STATES: Record<Decision['state'], string> = {
  ...{ DRAFT: 'Waits for approval', APPROVED: 'Approved', EXPIRED: 'Expired', ENDED: 'Ended' },
}
const noDecision = (): Values => ({
  ...{ id: crypto.randomUUID(), item: '', hs: '', rule: '1', made_by: 'OWN', reason: '', evidence: '' },
  ...{ on: todayIso(), until: '' },
})
export const decisionForm = (d?: Decision): Values => {
  const empty = noDecision()
  const own = d ? Object.entries(d).filter(([k]) => k in empty) : []
  return { ...empty, ...Object.fromEntries(own.map(([k, v]) => [k, said(v)])) }
}
export const DECISION_FIELDS: FieldSpec[] = [
  { key: 'item', label: 'GOODS', kind: 'goods', required: true },
  { key: 'hs', label: 'HS CODE', required: true, max: 14 },
  { key: 'rule', label: 'GENERAL RULE', kind: 'choice', required: true, options: choices(GENERAL_RULES) },
  { key: 'made_by', label: 'DECIDED BY', kind: 'choice', required: true, options: choices(MADE_BY) },
  { key: 'reason', label: 'REASON', required: true, max: 1000 },
  { key: 'evidence', label: 'EVIDENCE', required: true, hint: 'Ruling, data sheet, sample' },
  { key: 'on', label: 'DAY', kind: 'day', required: true },
  { key: 'until', label: 'VALID UNTIL', kind: 'day' },
]

// ---------- lists for everybody ----------
const REMEDIES = { ANTI_DUMPING: TAXES.ANTI_DUMPING, SAFEGUARD: TAXES.SAFEGUARD }
const formOf = (row: object | undefined, empty: Values): Values =>
  row ? { ...empty, ...Object.fromEntries(Object.entries(row).map(([k, v]) => [k, said(v)])) } : empty
export const remedyForm = (r?: Rules['remedies'][number]): Values =>
  formOf(r, {
    ...{ list: 'REMEDY', id: '', kind: 'ANTI_DUMPING', hs: '', origin: '', rate: '', goods: '', decision: '' },
    ...{ source: '', from: '', to: '', whole: 'true' },
  })
export const tariffForm = (v?: Rules['versions'][number]): Values =>
  formOf(v, { list: 'TARIFF', id: '', name: '', source: '', from: '', note: '' })
export const ruleFields = (v: Values): FieldSpec[] =>
  v.list === 'TARIFF'
    ? [
        { key: 'name', label: 'NAME', required: true },
        { key: 'from', label: 'FIRST DAY', kind: 'day', required: true },
        { key: 'source', label: 'SOURCE', max: 500 },
        { key: 'note', label: 'NOTE', max: 1000 },
      ]
    : [
        { key: 'kind', label: 'TAX', kind: 'choice', required: true, options: choices(REMEDIES) },
        { key: 'hs', label: 'HS CODE BEGINS WITH', required: true, max: 14 },
        { key: 'origin', label: 'COUNTRY OF ORIGIN', max: 2, hint: 'CN, empty for all' },
        { key: 'rate', label: 'RATE IN PERCENT', kind: 'number', required: true },
        { key: 'goods', label: 'GOODS THAT THE RULE MEANS', required: true, max: 500 },
        { key: 'decision', label: 'DECISION', required: true },
        { key: 'source', label: 'SOURCE', max: 500 },
        { key: 'from', label: 'FIRST DAY', kind: 'day', required: true },
        { key: 'to', label: 'LAST DAY', kind: 'day' },
        { key: 'whole', label: 'All goods of this HS code pay it', kind: 'tick' },
      ]

// ---------- versions ----------
const FIELDS: Record<string, string> = {
  ...{ regime: 'CUSTOMS REGIME', currency: 'CURRENCY', office: 'CUSTOMS OFFICE', loading: 'PORT OF LOADING' },
  ...{ discharge: 'PORT OF DISCHARGE', item: 'GOODS', description: 'DESCRIPTION', hs: 'HS CODE' },
  ...{ origin: 'COUNTRY OF ORIGIN', quantity: 'QUANTITY', uom: 'UNIT', gross: 'GROSS KG', net: 'NET KG' },
  ...{ value: 'CUSTOMS VALUE', preference: 'PREFERENCE', purpose: 'IMPORT PURPOSE', treatment: 'TREATMENT' },
}
export type Change = { line: number | null; what: string; was: string; now: string }
const differ = (line: number | null, was: Said, now: Said): Change[] =>
  Object.keys(FIELDS)
    .filter(k => said(was[k]) !== said(now[k]))
    .map(k => ({ line, what: FIELDS[k], was: said(was[k]) || '—', now: said(now[k]) || '—' }))
/** What a version changed against the one before it */
export function changesOf(v: Version, before: Version | undefined): Change[] {
  if (!before) return []
  const at = (x: Version, n: number) => x.said.lines.find(l => l.line === n) ?? {}
  const lines = [...new Set([...before.said.lines, ...v.said.lines].map(l => Number(l.line)))]
  return [...differ(null, before.said, v.said), ...lines.flatMap(n => differ(n, at(before, n), at(v, n)))]
}

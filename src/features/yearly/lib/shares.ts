// Production orders that used one material from several imports, and what each import may have of the accepted quantity.
import type { FieldSpec, Values } from '@/features/customs/fields'
import type { Opt } from '@/features/industrial/parts'
import type { Paper } from '@/shared/lib/papers'

type N = number | null
type S = string | null
export type Source = {
  /** The import line, else the lot */
  source: string
  lot_no: S
  regime: string
  used: number
  declaration_no: S
  line_no: N
  registered_on: S
}
export type Share = {
  id: string
  version: number
  method: 'LINES' | 'PROPORTION'
  accepted: number
  basis: string
  reference: string
  residual: number
  status: 'PROPOSED' | 'APPROVED' | 'REFUSED' | 'TAKEN_BACK' | 'REPLACED'
  decided_why: S
  day: string
  by: S
  decider: S
  papers: Paper[]
  lines: { source: string; weight: N; qty: number; used: number }[]
}
export type SharedOrder = {
  order_id: string
  order_no: string
  finished_on: string
  site_code: S
  product: string
  material: string
  uom: S
  figures: S
  produced: number
  accepted: number
  /** No approved share fits it as it is today */
  open: boolean
  sources: Source[]
  shares: Share[]
}

export const METHODS: Opt[] = [
  { value: 'LINES', label: 'A quantity for each import' },
  { value: 'PROPORTION', label: 'In proportion to weights' },
]
export const SHARE_STATES: Opt[] = [
  { value: 'PROPOSED', label: 'Waits for approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REFUSED', label: 'Refused' },
  { value: 'TAKEN_BACK', label: 'Taken back' },
  { value: 'REPLACED', label: 'Replaced' },
]
export const shareFields: FieldSpec[] = [
  { key: 'method', label: 'HOW IT IS DIVIDED', kind: 'choice', required: true, none: 'Choose', options: METHODS },
  { key: 'reference', label: 'NUMBER OF THE PAPER', required: true, max: 200 },
  { key: 'basis', label: 'WHAT THE SHARES ARE BASED ON', required: true, max: 2000 },
]
export const newShare: Values = { method: '', reference: '', basis: '' }
export const nameOfSource = (s: Source) =>
  s.declaration_no ? `${s.declaration_no} / ${s.line_no ?? ''}` : (s.lot_no ?? '—')

/** What the database gets: one number for each import, nothing worked out here */
export const shareToSave = (o: SharedOrder, v: Values) => ({
  ...{ order_id: o.order_id, material: o.material },
  ...{ method: v.method ?? '', reference: v.reference ?? '', basis: v.basis ?? '' },
  lines: o.sources.map(s => ({ source: s.source, value: v[s.source] ?? '' })),
})
/** The sum of what was typed, to compare it with the accepted quantity before saving */
export const typedTotal = (o: SharedOrder, v: Values) =>
  Number(o.sources.reduce((sum, s) => sum + (Number(v[s.source]) || 0), 0).toFixed(6))
/** What an import used beyond its approved quantity; empty while nothing is approved */
export function tooMuch(o: SharedOrder, s: Source): N {
  const line = o.open ? undefined : approved(o)?.lines.find(l => l.source === s.source)
  return line ? Number(Math.max(0, s.used - line.qty).toFixed(10)) : null
}
export const approved = (o: SharedOrder) => o.shares.find(h => h.status === 'APPROVED')

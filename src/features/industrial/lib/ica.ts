// The page INDUSTRIAL CONTROL AUTHORITY as the database gives it, its words and its forms.
import type { Paper } from '@/shared/lib/papers'

export type Opt = { value: string; label: string }
export type Loss = { code: string; pct: number; recoverable: boolean }
export type Line = {
  line_no: number
  item_code: string
  description: string | null
  stage: string | null
  method: string
  batch_qty: number | null
  loss_basis: string
  losses: Loss[]
  loss_pct: number
  net_qty: number
  gross_qty: number
  uom: string
  note: string | null
}
export type Layer = 'STANDARD' | 'SUBMITTED' | 'ACCEPTED'
export type Stage = { name: string; yield_pct: string }
export type Figures = {
  id: string
  layer: Layer
  norm_no: string
  version: number
  source_id: string | null
  item_code: string
  description: string | null
  site_code: string | null
  uom: string
  basis_qty: number
  stages: { name: string; yield_pct: number }[]
  yield_pct: number
  recipe_id: number | null
  valid_from: string | null
  valid_to: string | null
  status: 'DRAFT' | 'APPROVED' | 'SENT' | 'ANSWERED' | 'REFUSED' | 'REPLACED' | 'WITHDRAWN'
  application_no: string | null
  submitted_on: string | null
  document_no: string | null
  document_on: string | null
  study_ref: string | null
  conditions: string | null
  justification: string | null
  note: string | null
  reason: string | null
  prepared_by: string | null
  approved_by: string | null
  verified_by: string | null
  verified_at: string | null
  verified_how: string | null
  mine: boolean
  papers: Paper[]
  lines: Line[]
}
export type Kind = { code: string; name: string; bucket: string; recoverable: boolean }
export type Treatment = {
  id: string
  loss_code: string
  party: 'ORGANIZATION' | 'ICA'
  accepted: boolean
  physically_recoverable: boolean
  commercially_recoverable: boolean
  stock_treatment: string
  cost_treatment: string
  customs_treatment: string
  approved_pct: number | null
  basis: string
  disposal: string | null
  evidence: string | null
  valid_from: string
}
export type BomUse = {
  id: string
  item_code: string
  purpose: string
  recipe_id: number
  version: number
  valid_from: string
}
export type Dispute = {
  id: string
  item_code: string
  submission_no: string
  material: string | null
  kinds: string[]
  submitted_gross: number | null
  accepted_gross: number | null
  uom: string | null
  status: 'OPEN' | 'OBJECTED' | 'RESUBMITTED' | 'APPEALED' | 'REVISED' | 'CLOSED'
  position: string | null
  justification: string | null
  impact: number | null
  currency: string | null
  opened_on: string
  reason: string | null
  events: {
    id: number
    action: string
    happened_on: string
    reference: string | null
    note: string | null
    by: string | null
  }[]
}
export type Lot = { item_code: string; lot_no: string; regime: string; qty: number; icd: string | null }
export type Scrap = { item_code: string; uom: string | null; made: number; gone: number; left: number }
export type Recipe = {
  recipe_id: number
  version: number
  status: string
  effective_from: string
  base_qty: number
  lines: { item_code: string; qty: number; uom: string; method: string; loss_basis: string; losses: Loss[] }[]
}

export const LAYERS: Opt[] = [
  { value: 'STANDARD', label: 'Standard of the organization' },
  { value: 'SUBMITTED', label: 'Submitted to the authority' },
  { value: 'ACCEPTED', label: 'Accepted by the authority' },
]
export const METHODS: Opt[] = [
  { value: 'PER_UNIT', label: 'For the units of the product' },
  { value: 'PER_BATCH', label: 'For each batch' },
  { value: 'FIXED', label: 'Fixed for each order (set-up)' },
]
export const LOSS_BASES: Opt[] = [
  { value: 'NONE', label: 'No loss' },
  { value: 'NET', label: 'Share of the net quantity' },
  { value: 'GROSS', label: 'Share of the gross quantity' },
  { value: 'YIELD', label: 'From the yield of the stages' },
  { value: 'INCLUDED', label: 'Already in the quantity' },
]
export const PAPER_KINDS: Opt[] = [
  { value: 'DECISION', label: 'Document of the authority' },
  { value: 'APPLICATION', label: 'Application' },
  { value: 'STUDY', label: 'Technical study' },
  { value: 'CALCULATION', label: 'Calculation' },
  { value: 'INSPECTION', label: 'Inspection report' },
  { value: 'LETTER', label: 'Letter of the authority' },
  { value: 'OTHER', label: 'Other' },
]
export const STOCK: Opt[] = [
  { value: 'NONE', label: 'Not kept in stock' },
  { value: 'SCRAP_STOCK', label: 'Kept as scrap' },
  { value: 'BACK_TO_STOCK', label: 'Back to stock' },
]
export const COST: Opt[] = [
  { value: 'PRODUCT_COST', label: 'Part of the product cost' },
  { value: 'EXPENSE', label: 'Expense of the period' },
  { value: 'INCOME', label: 'Income when it is sold' },
  { value: 'RECEIVABLE', label: 'Claimed from somebody' },
]
export const CUSTOMS: Opt[] = [
  { value: 'WRITE_OFF', label: 'Written off without duty' },
  { value: 'DUTY_PAYABLE', label: 'Duty is due' },
  { value: 'DEDUCT', label: 'Taken off what is written off' },
  { value: 'IGNORE', label: 'No effect' },
]
export const PURPOSES: Opt[] = [
  { value: 'ENGINEERING', label: 'Engineering' },
  { value: 'MANUFACTURING', label: 'Manufacturing' },
  { value: 'COSTING', label: 'Costing' },
  { value: 'CUSTOMS', label: 'Customs' },
  { value: 'ORIGIN', label: 'Origin of the product' },
]
export const DISPUTE_KINDS: Opt[] = [
  { value: 'REFUSED', label: 'Submission refused' },
  { value: 'LOWER_CONSUMPTION', label: 'Less material accepted' },
  { value: 'HIGHER_CONSUMPTION', label: 'More material accepted' },
  { value: 'DIFFERENT_YIELD', label: 'Different yield' },
  { value: 'DIFFERENT_LOSS', label: 'Different loss' },
  { value: 'REFUSED_LOSS_KIND', label: 'Kind of loss not accepted' },
  { value: 'RECLASSIFIED', label: 'Loss put under another kind' },
  { value: 'REFUSED_MATERIAL', label: 'Material not accepted' },
  { value: 'ADDED_MATERIAL', label: 'Material added by the authority' },
]
export const DISPUTE_STEPS: (Opt & { from: Dispute['status'][] })[] = [
  { value: 'OBJECT', label: 'OBJECT', from: ['OPEN'] },
  { value: 'RESUBMIT', label: 'SUBMIT AGAIN', from: ['OPEN', 'OBJECTED', 'APPEALED'] },
  { value: 'APPEAL', label: 'APPEAL', from: ['OBJECTED', 'RESUBMITTED'] },
  { value: 'REVISE', label: 'REVISED ANSWER CAME', from: ['OBJECTED', 'RESUBMITTED', 'APPEALED'] },
  { value: 'CLOSE', label: 'CLOSE', from: ['OPEN', 'OBJECTED', 'RESUBMITTED', 'APPEALED', 'REVISED'] },
  { value: 'REOPEN', label: 'OPEN AGAIN', from: ['CLOSED'] },
]

export const labelIn = (list: Opt[], value: string | null) => list.find(x => x.value === value)?.label || value || '—'
export const qty = (n?: number | string | null) =>
  n === null || n === undefined || n === '' ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 6 })
export const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const kindOptions = (kinds: Kind[], not: string[] = ['REWORK', 'BY_PRODUCT']): Opt[] =>
  kinds.filter(k => !not.includes(k.bucket)).map(k => ({ value: k.code, label: k.name }))

// Forms --------------------------------------------------------------------------------------------------------------
export type LossForm = { code: string; pct: string }
export type LineForm = {
  item_code: string
  stage: string
  method: string
  batch_qty: string
  qty: string
  uom: string
  loss_basis: string
  losses: LossForm[]
}
export type FiguresForm = {
  id: string
  previous_id: string
  source_id: string
  layer: Layer
  norm_no: string
  item_code: string
  site_code: string
  basis_qty: string
  stages: Stage[]
  recipe_id: string
  valid_from: string
  valid_to: string
  application_no: string
  submitted_on: string
  document_no: string
  document_on: string
  study_ref: string
  conditions: string
  justification: string
  note: string
  lines: LineForm[]
}
const text = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(v))
export const newLine = (): LineForm => ({
  ...{ item_code: '', stage: '', method: 'PER_UNIT', batch_qty: '', qty: '', uom: '', loss_basis: 'NONE', losses: [] },
})
type Copied = Pick<Line, 'item_code' | 'uom' | 'method' | 'loss_basis' | 'losses'> & Partial<Line>
const lineOf = (l: Copied, typed: number): LineForm => ({
  ...{ item_code: l.item_code, stage: text(l.stage), method: l.method, batch_qty: text(l.batch_qty) },
  ...{ qty: String(typed), uom: l.uom, loss_basis: l.loss_basis },
  losses: l.losses.map(x => ({ code: x.code, pct: String(x.pct) })),
})
/** A stored line as it was typed: the gross quantity when the coefficient holds the loss, else the net one */
const storedLine = (l: Line) => lineOf(l, l.loss_basis === 'INCLUDED' ? l.gross_qty : l.net_qty)
export const recipeLine = (l: Recipe['lines'][number]) => lineOf(l, l.qty)
const EMPTY = {
  ...{ id: '', previous_id: '', source_id: '', norm_no: '', item_code: '', site_code: '', recipe_id: '' },
  ...{ valid_to: '', application_no: '', submitted_on: '', document_no: '', document_on: '', study_ref: '' },
  ...{ conditions: '', justification: '', note: '' },
}
export const newFigures = (layer: Layer, today: string): FiguresForm => ({
  ...EMPTY,
  ...{ layer, basis_qty: '1', stages: [], valid_from: today, lines: [newLine()] },
})
const copied = (f: Figures) => ({
  ...{ item_code: f.item_code, site_code: text(f.site_code), basis_qty: String(f.basis_qty) },
  stages: f.stages.map(s => ({ name: s.name, yield_pct: String(s.yield_pct) })),
  lines: f.lines.map(storedLine),
})
/** A draft as it is stored */
export const editFigures = (f: Figures): FiguresForm => ({
  ...{ id: f.id, previous_id: '', source_id: text(f.source_id), layer: f.layer, norm_no: f.norm_no },
  ...{ recipe_id: text(f.recipe_id), valid_from: text(f.valid_from), valid_to: text(f.valid_to) },
  ...{ application_no: text(f.application_no), submitted_on: text(f.submitted_on) },
  ...{ document_no: text(f.document_no), document_on: text(f.document_on), study_ref: text(f.study_ref) },
  ...{ conditions: text(f.conditions), justification: text(f.justification), note: text(f.note) },
  ...copied(f),
})
/** The next version of the same figures: nothing of the version before changes */
export const nextVersion = (f: Figures, today: string): FiguresForm => ({
  ...editFigures(f),
  ...{ id: '', previous_id: f.id, valid_from: today, valid_to: '' },
})
/** The submission made from a standard, or the answer to a submission: a copy to begin with */
export const nextLayer = (f: Figures, today: string): FiguresForm => ({
  ...newFigures(f.layer === 'STANDARD' ? 'SUBMITTED' : 'ACCEPTED', today),
  ...copied(f),
  source_id: f.id,
})

const share = (losses: LossForm[]) => losses.reduce((sum, l) => sum + (Number(l.pct) || 0), 0)
export const stageYield = (stages: Stage[]) => stages.reduce((y, s) => (y * (Number(s.yield_pct) || 0)) / 100, 100)
/** What the database will work out, shown while typing. The stored figures are the ones of the database. */
export function amounts(l: LineForm, stages: Stage[]) {
  const [q, p] = [Number(l.qty) || 0, share(l.losses)]
  const gross = {
    NONE: q,
    NET: (q * (100 + p)) / 100,
    GROSS: (q * 100) / (100 - p),
    YIELD: (q * 100) / stageYield(stages),
    INCLUDED: q,
  }[l.loss_basis]
  return { net: l.loss_basis === 'INCLUDED' ? (q * (100 - p)) / 100 : q, gross: gross ?? q }
}
/** How the gross quantity of a stored line came out */
export function lineSteps(l: Line, f: Pick<Figures, 'yield_pct'>) {
  const how: Record<string, string> = {
    NONE: `${qty(l.net_qty)}`,
    NET: `${qty(l.net_qty)} × (1 + ${qty(l.loss_pct)} %)`,
    GROSS: `${qty(l.net_qty)} ÷ (1 − ${qty(l.loss_pct)} %)`,
    YIELD: `${qty(l.net_qty)} ÷ ${qty(f.yield_pct)} %`,
    INCLUDED: `${qty(l.gross_qty)}`,
  }
  return [
    { what: 'Gross quantity', how: how[l.loss_basis] ?? '', result: `${qty(l.gross_qty)} ${l.uom}` },
    {
      what: 'Net quantity',
      how: l.loss_basis === 'INCLUDED' ? `${qty(l.gross_qty)} × (1 − ${qty(l.loss_pct)} %)` : qty(l.net_qty),
      result: `${qty(l.net_qty)} ${l.uom}`,
    },
    {
      what: 'Yield',
      how: `${qty(l.net_qty)} ÷ ${qty(l.gross_qty)} × 100`,
      result: `${qty((l.net_qty * 100) / l.gross_qty)} %`,
    },
  ]
}

export type TreatmentForm = Omit<Treatment, 'id' | 'approved_pct' | 'disposal' | 'evidence'> & {
  approved_pct: string
  disposal: string
  evidence: string
}
/** A first proposal for a kind of loss. What customs does with it is never proposed. */
const undecided = (k: Kind) => ({
  ...{ accepted: true, basis: 'GROSS', physically_recoverable: k.recoverable, commercially_recoverable: k.recoverable },
  ...{ stock_treatment: k.recoverable ? 'SCRAP_STOCK' : 'NONE', cost_treatment: 'PRODUCT_COST', customs_treatment: '' },
  ...{ approved_pct: null, disposal: null, evidence: null },
})
export function treatmentForm(k: Kind, party: Treatment['party'], today: string, now?: Treatment): TreatmentForm {
  const t = now ?? undecided(k)
  return {
    ...{ loss_code: k.code, party, valid_from: today, accepted: t.accepted, basis: t.basis },
    ...{ physically_recoverable: t.physically_recoverable, commercially_recoverable: t.commercially_recoverable },
    ...{ stock_treatment: t.stock_treatment, cost_treatment: t.cost_treatment, customs_treatment: t.customs_treatment },
    ...{ approved_pct: text(t.approved_pct), disposal: text(t.disposal), evidence: text(t.evidence) },
  }
}
/** The treatment that holds now, of the organization or of the authority */
export const treatmentOf = (all: Treatment[], code: string, party: Treatment['party'], today: string) =>
  all.find(t => t.loss_code === code && t.party === party && t.valid_from <= today)

export type UseForm = { item_code: string; purpose: string; recipe_id: string; valid_from: string }
export type DisputeForm = {
  id: string
  position: string
  justification: string
  impact: string
  currency: string
  action: string
  day: string
  reference: string
  note: string
}
export const disputeForm = (d: Dispute, today: string): DisputeForm => ({
  ...{ id: d.id, position: text(d.position), justification: text(d.justification), impact: text(d.impact) },
  ...{ currency: d.currency ?? 'EGP', action: '', day: today, reference: '', note: '' },
})

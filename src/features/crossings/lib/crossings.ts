// The four pages of docs/adr/0103 as public.fn_regime_home gives them: what each one is for, and the proof that goods are the same.
import type { FieldSpec, Values } from '@/features/customs/fields'
import type { Opt } from '@/features/industrial/parts'

export type Code = 'EXF' | 'EXT' | 'REX' | 'RIM'
type State = 'PREPARED' | 'RELEASED' | 'GONE' | 'FINISHED'
export type Wait = { what: string; state: string; no: string | null }
type Line = { id: string; item_code: string | null; description: string | null; quantity: number; uom: string | null }
export type Declaration = {
  id: string
  no: string | null
  status: string
  /** The import declarations these goods came with */
  imports: string[]
  waits: Wait[]
  lines: Line[]
}
export type Abroad = {
  id: number
  item_code: string | null
  description: string
  marks: string | null
  uom: string
  quantity: number
  open: number
  last_day: string | null
  back: number
  /** On the way back, not released by customs yet */
  coming: number
  sold: number
  ended: number
}
type Taken = {
  id: number
  item_code: string | null
  description: string
  marks: string | null
  quantity: number
  uom: string
  declaration: string | null
  line: number | null
  /** The shipment they left or came with, when the app knows it */
  from: string | null
}
export type Proof = {
  id: string
  method: string
  paper_no: string
  checked_on: string
  note: string | null
  undone_why: string | null
  by: string | null
}
export type Crossing = {
  file_id: string
  shipment_id: string
  ref: string
  party: string | null
  route: string | null
  use: string | null
  scenario: string | null
  from_place: string | null
  to_place: string | null
  closed: boolean
  earlier_ref: string | null
  state: State
  released_on: string | null
  left_on: string | null
  left_paper: string | null
  left_packages: number | null
  released_packages: number | null
  /** Why a return goes back, and the shipment the goods came with */
  why: string | null
  return_of: { id: string; ref: string } | null
  declarations: Declaration[]
  goods: Abroad[]
  taken: Taken[]
  need_proof: boolean
  proofs: Proof[]
}
export type Home = { on: boolean; may: boolean; today: string; files: Crossing[]; hidden: number; no_route: number }

type Page = { title: string; sub: string; hint: string; empty: string }
export const PAGES: Record<Code, Page> = {
  EXF: {
    title: 'PERMANENT EXPORTS',
    sub: 'Goods that leave for good: their declaration, the proof that they left, and what waits for it.',
    hint: 'Every customs file with a route of a permanent export stands here by itself. Temporary admission, drawback and export support can only be settled with an export that customs released.',
    empty: 'No permanent export here.',
  },
  EXT: {
    title: 'TEMPORARY EXPORTS',
    sub: 'Goods that are abroad for a time: why, until when, what came back and what was sold abroad.',
    hint: 'The last day is the one customs gave. Enter it in the customs file. Goods that come back are taken from here by the customs file of the import, goods that are sold abroad by the file of the final export.',
    empty: 'No temporary export here.',
  },
  REX: {
    title: 'RE-EXPORTS',
    sub: 'Goods that leave again as they came, each with its import declaration.',
    hint: 'Goods for a foreign vendor start with RETURN OF GOODS on a new shipping request. The customs file then names the import declaration by itself.',
    empty: 'No re-export here.',
  },
  RIM: {
    title: 'RE-IMPORTS',
    sub: 'Goods that came back, each with its export declaration and the proof that they are the same goods.',
    hint: 'Goods that a foreign customer sends back start with RETURN OF GOODS on a new shipping request. The customs file then names the export declaration by itself.',
    empty: 'No re-import here.',
  },
}
export const STATES: Record<State, string> = {
  PREPARED: 'Being prepared',
  RELEASED: 'Released by customs',
  GONE: 'Left customs',
  FINISHED: 'Finished',
}
export const WAITS: Record<string, string> = {
  SETTLES_TAD: 'Temporary admission',
  PROVES_DRW: 'Drawback',
  MAY_GET_EDF: 'Export support',
}
export const WAIT_STATES: Record<string, string> = {
  NOTHING_YET: 'Nothing written yet',
  BEING_WRITTEN: 'Being written',
  SENT_IN: 'Sent in',
  FINISHED: 'Finished',
}
export const METHODS: Opt[] = [
  { value: 'SERIAL_NUMBERS', label: 'Serial numbers' },
  { value: 'MARKS', label: 'Marks and labels' },
  { value: 'PHOTOS', label: 'Photos' },
  { value: 'INSPECTION', label: 'Inspection report of customs' },
  { value: 'LABORATORY', label: 'Result of a laboratory' },
  { value: 'CUSTOMS_SEAL', label: 'Customs seal' },
  { value: 'OTHER_WAY', label: 'Another way' },
]

const standing = (c: Crossing) => c.proofs.filter(p => !p.undone_why)
/** Goods that customs wants to recognise, and nobody wrote down how */
export const unproven = (c: Crossing) => !c.closed && c.need_proof && !standing(c).length
/** The next day on which goods have to be back; null when nothing is abroad or customs gave no day */
export const lastDay = (c: Crossing) =>
  c.goods
    .filter(g => g.open > 0 && g.last_day)
    .map(g => String(g.last_day))
    .sort()[0] ?? null
export const isLate = (c: Crossing, today: string) => {
  const day = lastDay(c)
  return !!day && day < today
}
const WAITS_DONE = ['SENT_IN', 'FINISHED']
/** What this export allows and nobody has sent in yet */
export const openWaits = (c: Crossing) =>
  c.declarations.flatMap(d => d.waits).filter(w => !WAITS_DONE.includes(w.state)).length

type Filter = { state: string; words: string }
const wordsOf = (c: Crossing) =>
  [
    ...[c.ref, c.party, c.earlier_ref, c.return_of?.ref],
    ...c.declarations.flatMap(d => [d.no, ...d.imports, ...d.lines.flatMap(l => [l.item_code, l.description])]),
    ...c.goods.flatMap(g => [g.item_code, g.description]),
    ...c.taken.flatMap(g => [g.item_code, g.description, g.declaration]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
export const shown = (rows: Crossing[], f: Filter) =>
  rows.filter(
    c =>
      (!f.state || c.state === f.state) &&
      f.words
        .toLowerCase()
        .split(/\s+/)
        .every(w => wordsOf(c).includes(w)),
  )
export const counted = (h: Home) => ({
  late: h.files.filter(c => isLate(c, h.today)).length,
  unproven: h.files.filter(unproven).length,
  waits: h.files.reduce((n, c) => n + openWaits(c), 0),
})

export const proofForm = (c: Crossing, today: string): Values => ({
  ...{ file: c.file_id, method: '', paper_no: '', checked_on: today, note: '' },
})
export const PROOF_FIELDS: FieldSpec[] = [
  { key: 'method', label: 'HOW THE GOODS ARE RECOGNISED', kind: 'choice', required: true, options: METHODS },
  { key: 'paper_no', label: 'NUMBER OF THE PAPER', required: true },
  { key: 'checked_on', label: 'DAY OF THE CHECK', kind: 'day', required: true },
  { key: 'note', label: 'NOTE', max: 2000 },
]

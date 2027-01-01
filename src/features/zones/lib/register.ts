// Entry permits, approvals of the authority, goods outside for a time and fees of one kind of zone, as the database gives them.
import { labelIn } from './zones'

export type EntryGoods = { item_code: string; quantity: number; uom: string; used: number }
export type Entry = {
  id: string
  permit_no: string
  authority: string
  issued_on: string
  last_day: string
  paper: string | null
  note: string | null
  ended_why: string | null
  goods: EntryGoods[]
  shipments: string[]
}
export type Approval = {
  id: string
  kind: string
  approval_no: string
  authority: string
  item_code: string | null
  shipment: string | null
  granted_on: string
  valid_until: string | null
  paper: string | null
  note: string | null
  undone_why: string | null
  by: string | null
}
export type OutsideMove = {
  id: number
  kind: 'BACK' | 'STAYED' | 'NEW_DAY'
  qty: number | null
  moved_on: string
  new_day: string | null
  paper_no: string
  undone_why: string | null
}
export type Outside = {
  id: string
  item_code: string
  lot_no: string | null
  qty: number
  uom: string | null
  purpose: string
  holder: string
  out_on: string
  last_day: string
  paper_no: string
  note: string | null
  undone_why: string | null
  left: number
  moves: OutsideMove[]
}
export type Fee = {
  id: string
  name: string
  jurisdiction: string
  direction: string
  basis: string
  rate: number
  currency: string
  uom: string | null
  least: number | null
  most: number | null
  source_id: string
  effective_from: string
  effective_to: string | null
  note: string | null
  regulation: string
  article: string | null
  verified_on: string | null
}
export type Due = {
  declaration_id: string
  declaration_no: string | null
  direction: 'IMPORT' | 'EXPORT'
  released_on: string
  fee: string
  amount: number | null
  currency: string
  confirmed: boolean
}
export type Register = {
  may: boolean
  is_admin: boolean
  today: string
  entries: Entry[]
  approvals: Approval[]
  outside: Outside[]
  fees: Fee[]
  due: Due[]
}

/** What a person writes down here; the approvals of a transfer are written in the customs file */
export const APPROVED = [
  { value: 'GOODS', label: 'Goods that the licence does not name' },
  { value: 'OUTSIDE', label: 'Goods that leave the zone for a time' },
  { value: 'MOVEMENT', label: 'One movement' },
]
export const ALL_APPROVED = [
  ...APPROVED,
  { value: 'LEAVE', label: 'Transfer: the goods leave this zone' },
  { value: 'ENTER', label: 'Transfer: the goods enter this zone' },
  { value: 'MOVE', label: 'Transfer between two zones of this kind' },
]
export const PURPOSES = [
  { value: 'PROCESSING', label: 'Processing' },
  { value: 'REPAIR', label: 'Repair' },
  { value: 'EXHIBITION', label: 'Exhibition' },
  { value: 'TEST', label: 'Test' },
]
export const DIRECTIONS = [
  { value: 'IN', label: 'Goods that come in' },
  { value: 'OUT', label: 'Goods that go out' },
  { value: 'BOTH', label: 'Both ways' },
]
export const FEE_BASES = [
  { value: 'VALUE', label: '% of the customs value' },
  { value: 'UNIT', label: 'For each unit' },
  { value: 'DECLARATION', label: 'For each declaration' },
  { value: 'YEAR', label: 'For each year' },
]
export const MOVES = [
  { value: 'BACK', label: 'Came back' },
  { value: 'STAYED', label: 'Stayed outside under a declaration' },
  { value: 'NEW_DAY', label: 'Later last day' },
]

/** Where a paper with a last day stands */
export function standing(last: string | null, today: string, over: boolean) {
  if (over) return 'ENDED'
  return last && last < today ? 'LATE' : 'HOLDS'
}
export const STANDING = [
  { value: 'HOLDS', label: 'Holds' },
  { value: 'LATE', label: 'Last day is over' },
  { value: 'ENDED', label: 'Ended' },
]
/** Where goods that left for a time stand */
export function outsideState(o: Pick<Outside, 'left' | 'last_day' | 'undone_why'>, today: string) {
  if (o.undone_why) return 'TAKEN BACK'
  if (o.left <= 0) return 'CLOSED'
  return o.last_day < today ? 'LATE' : 'OUTSIDE'
}

export type GoodsRow = { item_code: string; quantity: string }
export type EntryForm = typeof NO_ENTRY & { goods: GoodsRow[] }
/** The boxes of a window: the empty ones, filled with what the row already says */
const filled = <T extends Record<string, string>>(empty: T, row?: object): T => {
  const said = Object.entries(row ?? {}).filter(([k, v]) => k in empty && v !== null)
  return { ...empty, ...Object.fromEntries(said.map(([k, v]) => [k, String(v)])) }
}
const NO_ENTRY = { id: '', permit_no: '', authority: '', issued_on: '', last_day: '', paper: '', note: '' }
/** An entry permit as its window shows it; without one, an empty one with one line for goods */
export const entryForm = (e?: Entry): EntryForm => ({
  ...filled(NO_ENTRY, e),
  goods: e?.goods.map(g => ({ item_code: g.item_code, quantity: String(g.quantity) })) ?? [NO_GOODS],
})
export const NO_GOODS: GoodsRow = { item_code: '', quantity: '' }
/** Only the lines that say something are sent */
export const entryToSave = (f: EntryForm) => ({ ...f, goods: f.goods.filter(g => g.item_code || g.quantity) })

export const approvalForm = (today: string) => ({
  ...{ kind: 'GOODS', approval_no: '', authority: '', item_code: '', shipment: '' },
  ...{ granted_on: today, valid_until: '', paper: '', note: '' },
})
export type ApprovalForm = ReturnType<typeof approvalForm>

export const outForm = (today: string) => ({
  ...{ action: 'OUT', item_code: '', lot_no: '', qty: '', purpose: 'PROCESSING', holder: '' },
  ...{ day: today, last_day: '', paper_no: '', note: '' },
})
export type OutForm = ReturnType<typeof outForm>

const NO_FEE = {
  ...{ id: '', name: '', direction: 'IN', basis: 'VALUE', rate: '', currency: 'EGP', uom: '', least: '', most: '' },
  ...{ source_id: '', effective_from: '', effective_to: '', note: '' },
}
export type FeeForm = typeof NO_FEE
/** A fee as its window shows it; without one, an empty one */
export const feeForm = (r?: Fee): FeeForm => filled(NO_FEE, r)

/** The rate in words that need no table: 1 %, or 25 EGP with its basis beside it */
export const rateOf = (r: Pick<Fee, 'basis' | 'rate' | 'currency' | 'uom'>) =>
  r.basis === 'VALUE' ? `${r.rate} %` : `${r.rate} ${r.currency}${r.uom ? ` / ${r.uom}` : ''}`
export const moveName = (m: Pick<OutsideMove, 'kind'>) => labelIn(MOVES, m.kind)

// Guarantees and claims as the database gives them, the words of their codes, and what can be done next with a claim.
import { minus, percentOf } from '@/shared/lib/exact'
import type { LetterWait } from '@/features/industrial/letters'
import type { Paper } from '@/shared/lib/papers'
import type { Programme } from './programmes'
import type { Trademark, TrademarkRate } from './trademarks'

type Opt = { value: string; label: string }
/** Drawback, the refund for refused goods of a home use import, and export support: never mixed in one claim */
export type ClaimKind = 'DRW' | 'FNL' | 'EDF'

export type Move = {
  id: number
  kind: string
  amount: number | null
  new_expiry: string | null
  moved_on: string
  reference: string | null
  note: string | null
  declaration_id: string | null
  declaration_no: string | null
  /** What the amount stands for, by how much it changed the guarantee, and the other guarantee when one replaced the other */
  component: string | null
  change: number | null
  other: string | null
  reversed: boolean
}
export type Guarantee = {
  id: string
  guarantee_no: string
  kind: string
  issuer: string | null
  /** In whose favour it is given */
  beneficiary: string | null
  scheme: string
  currency: string
  amount: number
  issued_on: string
  expires_on: string | null
  renew_on: string | null
  /** What the bank takes for it, in its own currency */
  charges: number | null
  /** What it stands for; empty: everything */
  covers: string[] | null
  ended_on: string | null
  ended_how: 'CANCELLED' | 'REPLACED' | null
  replaced_with: string | null
  papers: Paper[]
  last_day: string | null
  note: string | null
  used: number
  moves: Move[]
  /** A release, reversal, return or replacement that a second person has to approve */
  /** own_ok: the Portal Super Admin, who approves the own work too */
  waits?: {
    id: string
    kind: string
    amount: number | null
    mine: boolean
    own_ok?: boolean
    by: string | null
  } | null
}
/** The four statuses of a guarantee (docs/adr/0111). A part is released when customs gave back any amount of it. */
export const guaranteeStatus = (g: Pick<Guarantee, 'ended_on' | 'last_day' | 'moves'>, today: string) => {
  if (g.ended_on) return 'Closed'
  if (g.last_day && g.last_day < today) return 'Expired'
  return g.moves.some(x => x.kind === 'RELEASE' && !x.reversed) ? 'Partially released' : 'Active'
}
export type ClaimLine = {
  declaration_line_id: string
  basis: number | null
  rate_pct: number | null
  /** What the support programme adds or takes off, and its rule for it */
  addition: number
  deduction: number
  adjust_rule: string | null
  /** The own registered trademark the goods were exported under, and what the support adds for it in % of the value */
  trademark_id: string | null
  trademark_pct: number | null
  trademark: string | null
  amount: number
  declaration_no: string | null
  line_no: number
  item_code: string | null
  description: string | null
}
export type ClaimEvent = {
  id: number
  action: string
  to_status: string
  amount: number | null
  rejected: number | null
  happened_on: string
  reference: string | null
  note: string | null
  by: string | null
  reversed: boolean
}
export type Claim = {
  id: string
  module: ClaimKind
  claim_no: string
  programme: string | null
  authority: string | null
  authority_ref: string | null
  currency: string
  status: string
  submitted_on: string | null
  due_on: string | null
  source_id: string | null
  note: string | null
  prepared_by: string | null
  claimed: number
  approved: number
  rejected: number
  received: number
  written_off: number
  /** Export support that Finance has booked as income */
  recognised: number
  lines: ClaimLine[]
  events: ClaimEvent[]
  files: Paper[]
}
export type Money = {
  currency: string
  suspended: number
  suspended_unknown: number
  guaranteed: number
  guarantee_used: number
  guarantee_expired: number
  duty_paid: number
  duty_back: number
  /** of home use imports, for goods that were refused and left again */
  home_back: number
  home_claimed: number
  duty_claimed: number
  not_sent: number
  pending: number
  outstanding: number
  received: number
  refused: number
}
export type Deadline = { kind: string; what: string; due: string; days_left: number; told_on: string | null }
type SourceStatus =
  ('UNVERIFIED' | 'LOCATED' | 'UNDER_REVIEW' | 'VERIFIED') | ('APPROVED' | 'SUPERSEDED' | 'EXPIRED' | 'DISPUTED')
/** What an authority still has to say (cst.evidence_gap) */
export type Gap = {
  id: string
  module: string
  what: string
  authority: string
  effect: string | null
  priority: number
  status: string
  asked_on: string | null
  received_on: string | null
  reference: string | null
  source_id: string | null
  note: string | null
}
export type Source = {
  id: string
  module: string
  jurisdiction: string
  authority: string
  regulation: string
  article: string | null
  says: string
  url: string | null
  effective_from: string | null
  effective_to: string | null
  evidence: string
  verified_on: string | null
  review_on: string | null
  note: string | null
  official_title?: string | null
  source_document?: string | null
  published_on?: string | null
  organization_type?: string | null
  regime?: string | null
  product_category?: string | null
  basis?: string | null
  formula?: string | null
  rate?: string | null
  exceptions?: string | null
  date_convention?: string | null
  stated?: string | null
  approved_on?: string | null
  approved_name?: string | null
  approved_as?: string | null
  approval_ref?: string | null
  /** Worked out by the database from the facts above */
  status?: SourceStatus
  versions?: { id: number; day: string; why: string | null; was: Record<string, unknown> }[]
  /** Every time the source was opened again, the newest first */
  checks?: Reading[]
}
export type Reading = {
  id: number
  read_on: string
  outcome: string
  url: string | null
  found: string
  reader: 'PERSON' | 'ASSISTANT'
}
export type Home = {
  on: { CST: boolean; DRW: boolean; EDF: boolean; FNL: boolean; TAD: boolean }
  two_people: boolean
  /** How many days before a last day the managers get a message; none = no messages */
  notice_days: number[]
  me: string | null
  organization: string
  is_admin: boolean
  guarantees: Guarantee[]
  waits?: LetterWait[]
  claims: Claim[]
  deadlines: Deadline[]
  money: Money[]
  programmes: Programme[]
  trademarks: Trademark[]
  trademark_rates: TrademarkRate[]
  sources: Source[]
  gaps?: Gap[]
}
/** An import line with paid duty: what is proven and what other claims already ask for */
export type DutyLine = {
  line_id: string
  declaration_no: string | null
  line_no: number
  item_code: string | null
  description: string | null
  currency: string
  paid: number
  last_day: string | null
  share_used: number
  share_proven: number
  entitled: number
  claimed: number
}
export type ExportLine = {
  line_id: string
  declaration_no: string | null
  line_no: number
  item_code: string | null
  description: string | null
  quantity: number | null
  uom: string | null
  status: string
  released_at: string | null
  hs_code: string | null
  currency: string
  value: number | null
  claimed: Record<string, number>
  /** What a registered trademark adds for an export of that day, and the own trademark with the name of the brand */
  trademark_pct: number | null
  trademark_id: string | null
}
export type Payment = {
  declaration_id: string
  declaration_no: string | null
  regime: string
  status: string
  paid_on: string | null
  payment_ref: string | null
  currency: string
  suspended: boolean
  lines: {
    line_id: string
    line_no: number
    item_code: string | null
    description: string | null
    duty_estimate: number | null
    /** a number from the database, a text while it is typed */
    duty_paid: number | string | null
  }[]
}

export const GUARANTEE_KINDS: Opt[] = [
  { value: 'BANK', label: 'Bank guarantee' },
  { value: 'LETTER', label: 'Letter of guarantee' },
  { value: 'INSURANCE', label: 'Insurance policy' },
  { value: 'CASH', label: 'Cash deposit' },
  { value: 'CORPORATE', label: 'Corporate guarantee' },
  { value: 'CREDIT', label: 'Credit facility' },
  { value: 'OTHER', label: 'Other' },
]
/** A guarantee in the boxes of its window */
export type GuaranteeForm = Record<
  | 'id'
  | 'guarantee_no'
  | 'kind'
  | 'issuer'
  | 'beneficiary'
  | 'scheme'
  | 'currency'
  | 'amount'
  | 'issued_on'
  | 'expires_on'
  | 'renew_on'
  | 'charges'
  | 'covers'
  | 'note',
  string
>
export const newGuarantee: GuaranteeForm = {
  id: '',
  guarantee_no: '',
  kind: 'BANK',
  issuer: '',
  beneficiary: '',
  scheme: 'ANY',
  currency: 'EGP',
  amount: '',
  issued_on: '',
  expires_on: '',
  renew_on: '',
  charges: '',
  covers: '',
  note: '',
}
export const guaranteeForm = (g: Guarantee) =>
  Object.fromEntries(Object.keys(newGuarantee).map(k => [k, String(g[k as keyof Guarantee] ?? '')])) as GuaranteeForm

export const SCHEMES: Opt[] = [
  { value: 'ANY', label: 'Any regime' },
  { value: 'TAD', label: 'Temporary admission' },
  { value: 'TMP', label: 'Temporary release' },
  { value: 'DRW', label: 'Drawback' },
  { value: 'FZN', label: 'Free zone' },
  { value: 'EZN', label: 'Economic zone' },
  { value: 'BWH', label: 'Customs bonded warehouse' },
  { value: 'TRANSIT', label: 'Transit' },
]
export const MOVES: Opt[] = [
  { value: 'USE', label: 'Use for a declaration' },
  { value: 'RELEASE', label: 'Released by customs' },
  { value: 'EXTEND', label: 'New last day' },
  { value: 'AMEND', label: 'New amount' },
  { value: 'CLAIM', label: 'Claimed by customs' },
  { value: 'REPLACE', label: 'Replaced by another guarantee' },
  { value: 'CANCEL', label: 'Given back' },
]
export const COMPONENTS: Opt[] = [
  { value: 'DUTY', label: 'Duty' },
  { value: 'VAT', label: 'VAT' },
  { value: 'CHARGE', label: 'Other charges' },
]
/** The covers of the window (DUTY,VAT) as the database takes them; empty is everything */
export const coversOf = (f: GuaranteeForm) => ({ ...f, covers: f.covers ? f.covers.split(',') : [] })
/** The covers of the window with one more or one less */
export const withCover = (covers: string, value: string, on: boolean) =>
  [...covers.split(',').filter(c => c && c !== value), ...(on ? [value] : [])].join(',')
export const CLAIM_KINDS: Opt[] = [
  { value: 'DRW', label: 'Duty back on exports (drawback)' },
  { value: 'FNL', label: 'Duty back on refused goods (home use)' },
  { value: 'EDF', label: 'Export support' },
]
export const STATUSES: Opt[] = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'REVIEW', label: 'Waits for approval' },
  { value: 'READY', label: 'Approved by us' },
  { value: 'SUBMITTED', label: 'Sent' },
  { value: 'UNDER_REVIEW', label: 'Being examined' },
  { value: 'INFO_REQUESTED', label: 'Documents asked' },
  { value: 'PART_APPROVED', label: 'Partly approved' },
  { value: 'APPROVED', label: 'Approved by the authority' },
  { value: 'REJECTED', label: 'Refused' },
  { value: 'APPEALED', label: 'Appealed' },
  { value: 'CLOSED', label: 'Closed' },
  { value: 'CANCELLED', label: 'Cancelled' },
]
export const DEADLINES: Opt[] = [
  { value: 'CUSTODY', label: 'Goods in customs custody' },
  { value: 'GUARANTEE', label: 'Guarantee ends' },
  { value: 'SUBCONTRACT', label: 'Goods back from a subcontractor' },
  { value: 'ACID', label: 'ACID number ends' },
  { value: 'PERMIT', label: 'Permit or approval ends' },
  { value: 'CLAIM', label: 'Claim' },
  { value: 'RETURN', label: 'Goods exported again: release by' },
  { value: 'PROGRAMME', label: 'Support programme: apply by' },
  { value: 'LICENCE', label: 'Licence of a free zone ends' },
  { value: 'EZ_LICENCE', label: 'Licence of an economic zone ends' },
  { value: 'ZONE_ENTRY', label: 'Entry permit of a free zone ends' },
  { value: 'EZ_ENTRY', label: 'Entry permit of an economic zone ends' },
  { value: 'ZONE_APPROVAL', label: 'Approval of a free zone ends' },
  { value: 'EZ_APPROVAL', label: 'Approval of an economic zone ends' },
  { value: 'ZONE_OUTSIDE', label: 'Goods have to be back in the free zone' },
  { value: 'EZ_OUTSIDE', label: 'Goods have to be back in the economic zone' },
  { value: 'WAREHOUSE', label: 'Licence of a bonded warehouse ends' },
  { value: 'TRANSIT', label: 'Transit has to arrive' },
  { value: 'ABROAD', label: 'Goods have to be back from abroad' },
  { value: 'ORIGIN', label: 'Proof of origin ends' },
  { value: 'ORIGIN_CHECK', label: 'Check of a proof of origin: answer by' },
  { value: 'QIZ', label: 'Qualified zone period ends' },
  { value: 'AUTHORITY_MOVE', label: 'Goods under custody have to reach the warehouse' },
  { value: 'AUTHORITY_APPEAL', label: 'Last day to appeal' },
  { value: 'AUTHORITY_RETEST', label: 'Last day to ask for a new test' },
  { value: 'AUTHORITY_RETURN', label: 'Refused goods have to be back in the customs area' },
  { value: 'AUTHORITY_SAMPLES', label: 'Last day to collect the samples' },
  { value: 'AUTHORIZATION', label: 'Customs authorization ends' },
  { value: 'MANDATE', label: 'Mandate of a customs broker ends' },
  { value: 'IDA_LICENCE', label: 'Industrial licence or register ends' },
  { value: 'IDA_FOLLOW_UP', label: 'Industrial licence: look again' },
  { value: 'IDA_ANSWER', label: 'Answer to the industrial authority is due' },
  { value: 'IDA_APPROVAL', label: 'Import approval ends' },
  { value: 'MACHINE', label: 'Machine has to leave' },
  { value: 'DEFERRAL', label: 'Deferred charge is due' },
  { value: 'RENEWAL', label: 'Renew the guarantee' },
  { value: 'YEAR_CLOSE', label: 'Fiscal year: books close' },
  { value: 'PERIOD_CLOSE', label: 'Period has to be closed' },
  { value: 'SETTLEMENT', label: 'Settlement with customs is due' },
  { value: 'COST_ADJUSTMENT', label: 'Finance answers on a landed cost adjustment' },
  { value: 'SOURCE', label: 'Check the legal source' },
  { value: 'DISPUTE', label: 'Dispute with customs: appeal by' },
  { value: 'FINDING', label: 'Finding has to be closed' },
  { value: 'ACTION', label: 'Corrective action is due' },
]
export const MODULES: Opt[] = [
  { value: 'CST', label: 'Customs' },
  { value: 'FNL', label: 'Permanent import / final release' },
  { value: 'TAD', label: 'Temporary admission' },
  { value: 'DRW', label: 'Drawback' },
  { value: 'QIZ', label: 'QIZ' },
  { value: 'EDF', label: 'Export support' },
  { value: 'FZN', label: 'Free zone' },
  { value: 'EZN', label: 'Economic zone' },
  { value: 'LCM', label: 'Landed cost' },
  { value: 'COO', label: 'Certificate of origin' },
  { value: 'TMP', label: 'Temporary release' },
  { value: 'IDA', label: 'Industrial development' },
  { value: 'ICA', label: 'Industrial control' },
]
export const EVIDENCE: Opt[] = [
  { value: 'OFFICIAL', label: 'Page of the authority' },
  { value: 'SECONDARY', label: 'Translation or summary' },
  { value: 'NONE', label: 'No source found' },
]
export const STATUS: Record<SourceStatus, string> = {
  UNVERIFIED: 'Unverified',
  LOCATED: 'Source located',
  UNDER_REVIEW: 'Under review',
  VERIFIED: 'Verified against official source',
  APPROVED: 'Professionally approved',
  SUPERSEDED: 'Superseded',
  EXPIRED: 'Expired',
  DISPUTED: 'Disputed',
}
/** What a source showed when it was opened again */
export const OUTCOMES: Opt[] = [
  { value: 'SAME', label: 'It says the same' },
  { value: 'CHANGED', label: 'It has changed' },
  { value: 'CHANGE_AHEAD', label: 'A change is coming' },
  { value: 'NOT_FOUND', label: 'Nothing found' },
  { value: 'NOT_REACHED', label: 'The page did not answer' },
]
/** What a person can say about a source beside its confirmation */
export const STATED: Opt[] = [
  { value: '', label: 'Nothing special' },
  { value: 'UNDER_REVIEW', label: 'Under review' },
  { value: 'SUPERSEDED', label: 'Superseded' },
  { value: 'DISPUTED', label: 'Disputed' },
]
export const GAP_STATUS: Opt[] = [
  { value: 'OPEN', label: 'Not asked yet' },
  { value: 'ASKED', label: 'Asked' },
  { value: 'RECEIVED', label: 'Paper received' },
  { value: 'CLOSED', label: 'Closed' },
]
export const labelIn = (list: Opt[], value: string) => list.find(x => x.value === value)?.label || value

/** What the window of a step asks for */
export type Step = {
  action: string
  label: string
  from: string[]
  /** Only claims of this kind have the step */
  only?: ClaimKind
  amount?: string
  refused?: boolean
  reference?: 'must' | 'may'
  reason?: 'must' | 'may'
  due?: boolean
  danger?: boolean
}
const OPEN = ['SUBMITTED', 'UNDER_REVIEW', 'INFO_REQUESTED', 'PART_APPROVED', 'APPEALED']
const STEPS: Step[] = [
  { action: 'REVIEW', label: 'Send for approval', from: ['DRAFT'], reason: 'may' },
  { action: 'APPROVE', label: 'Approve', from: ['REVIEW'], reason: 'may' },
  { action: 'SUBMIT', label: 'Record that it was sent', from: ['READY'], reference: 'must', due: true },
  { action: 'EXAMINE', label: 'The authority examines it', from: ['SUBMITTED', 'INFO_REQUESTED'], due: true },
  {
    action: 'ASK',
    label: 'The authority asks for documents',
    from: ['SUBMITTED', 'UNDER_REVIEW', 'APPEALED'],
    reason: 'may',
    due: true,
  },
  {
    action: 'DECIDE',
    label: 'Record the decision',
    from: OPEN,
    amount: 'APPROVED AMOUNT',
    refused: true,
    reference: 'must',
  },
  {
    action: 'RECEIVE',
    label: 'Record money received',
    from: ['PART_APPROVED', 'APPROVED', 'APPEALED'],
    amount: 'AMOUNT',
    reference: 'must',
  },
  {
    action: 'APPEAL',
    label: 'Appeal',
    from: ['PART_APPROVED', 'REJECTED'],
    reason: 'must',
    reference: 'may',
    due: true,
  },
  {
    action: 'RECOGNISE',
    label: 'Record that Finance recognised it',
    from: [...OPEN, 'APPROVED'],
    only: 'EDF',
    amount: 'AMOUNT',
    reference: 'must',
  },
  { action: 'CLOSE', label: 'Close the claim', from: ['PART_APPROVED', 'APPROVED', 'REJECTED'], reason: 'may' },
  {
    action: 'WRITE_OFF',
    label: 'Write off the rest',
    from: ['PART_APPROVED', 'APPROVED'],
    amount: 'AMOUNT',
    reason: 'must',
    danger: true,
  },
  { action: 'BACK', label: 'Send back to draft', from: ['REVIEW', 'READY'], reason: 'must' },
  {
    action: 'CANCEL',
    label: 'Cancel the claim',
    from: ['DRAFT', 'REVIEW', 'READY', 'SUBMITTED', 'UNDER_REVIEW', 'INFO_REQUESTED'],
    reason: 'must',
    danger: true,
  },
]
export const stepsFor = (c: Pick<Claim, 'status' | 'module'>) =>
  STEPS.filter(s => s.from.includes(c.status) && (!s.only || s.only === c.module))

/** Steps of the history that have no window of their own */
export const stepLabel = (action: string) =>
  action === 'REVERSE' ? 'Reversed' : STEPS.find(s => s.action === action)?.label || action

export const undecided = (c: Pick<Claim, 'claimed' | 'approved' | 'rejected'>) =>
  minus(c.claimed, [c.approved, c.rejected])
export const toReceive = (c: Pick<Claim, 'approved' | 'received' | 'written_off'>) =>
  minus(c.approved, [c.received, c.written_off])

/** What Finance can still book as income: never what was refused */
const toRecognise = (c: Pick<Claim, 'claimed' | 'rejected' | 'recognised'>) =>
  minus(c.claimed, [c.rejected, c.recognised])

/** The amount a step usually has: all that is still open */
export const usualAmount = (c: Claim, action: string) => {
  if (action === 'DECIDE') return c.status === 'APPEALED' && undecided(c) === 0 ? c.rejected : undecided(c)
  if (action === 'RECOGNISE') return toRecognise(c)
  return action === 'RECEIVE' || action === 'WRITE_OFF' ? toReceive(c) : 0
}

/** The boxes of a claim line that nobody has filled in */
const BLANK = {
  ...{ amount: '', basis: '', rate_pct: '', addition: '', deduction: '', adjust_rule: '' },
  ...{ trademark_id: '', trademark_pct: '' },
}
export type LineForm = typeof BLANK & { declaration_line_id: string }
export type ClaimForm = {
  id?: string
  module: ClaimKind
  claim_no: string
  programme: string
  authority: string
  due_on: string
  source_id: string
  note: string
  lines: LineForm[]
}
export const newClaim = (module: ClaimKind): ClaimForm => ({
  module,
  claim_no: '',
  programme: '',
  authority: '',
  due_on: '',
  source_id: '',
  note: '',
  lines: [],
})
const text = (v?: string | number | null) => String(v ?? '')
export const claimForm = (c: Claim): ClaimForm => ({
  id: c.id,
  module: c.module,
  claim_no: c.claim_no,
  programme: text(c.programme),
  authority: text(c.authority),
  due_on: text(c.due_on),
  source_id: text(c.source_id),
  note: text(c.note),
  lines: c.lines.map(l => ({
    declaration_line_id: l.declaration_line_id,
    amount: text(l.amount),
    basis: text(l.basis),
    rate_pct: text(l.rate_pct),
    addition: text(l.addition || null),
    deduction: text(l.deduction || null),
    adjust_rule: text(l.adjust_rule),
    trademark_id: text(l.trademark_id),
    trademark_pct: text(l.trademark_pct),
  })),
})

/** The claim with one line changed, added, or (empty) taken out */
export function withLine(f: ClaimForm, id: string, part: Partial<LineForm> | null): ClaimForm {
  const others = f.lines.filter(l => l.declaration_line_id !== id)
  if (!part) return { ...f, lines: others }
  const was = f.lines.find(l => l.declaration_line_id === id)
  return {
    ...f,
    lines: [...others, { ...BLANK, ...was, ...part, declaration_line_id: id }],
  }
}

/** What is left of an import line for this claim; its own amount counts as free, because the save replaces it */
export const dutyLeft = (l: DutyLine, mine = 0) => Math.max(0, minus(l.entitled, [l.claimed, -mine]))

/** The claim with everything that is proven and not claimed yet. One claim has one currency: that of its lines, or of the first import. */
export function withAllDuty(f: ClaimForm, rows: DutyLine[], mine: LineForm[] = []): ClaimForm {
  const free = rows
    .map(r => ({ r, left: dutyLeft(r, Number(mine.find(l => l.declaration_line_id === r.line_id)?.amount) || 0) }))
    .filter(x => x.left > 0)
  const chosen = rows.find(r => f.lines.some(l => l.declaration_line_id === r.line_id))
  const currency = (chosen || free[0]?.r)?.currency
  return free
    .filter(x => x.r.currency === currency)
    .reduce((now, x) => withLine(now, x.r.line_id, { amount: String(x.left) }), f)
}

/** What is left of the value of an export line in a programme */
export const valueLeft = (l: ExportLine, programme: string, mine = 0) =>
  Math.max(0, minus(l.value, [l.claimed[programme.trim().toUpperCase()], -mine]))

/** Value times rate and times what an own trademark adds, with what the programme adds and takes off */
export const support = (l: Pick<LineForm, 'basis' | 'rate_pct' | 'addition' | 'deduction' | 'trademark_pct'>) =>
  minus(percentOf(l.basis, l.rate_pct), [l.deduction, -Number(l.addition), -percentOf(l.basis, l.trademark_pct)])

export const colorOf = (daysLeft: number) => (daysLeft < 0 ? 'red' : daysLeft <= 30 ? 'orange' : 'sec')

/** The period a last day is in, by the days that are left (cst.fn_last_day_level). A reminder only: it never moves the day. */
const LEVELS: [number, string][] = [
  ...([
    [-1, 'Escalation'],
    [1, 'Immediate action'],
    [7, 'Critical'],
    [15, 'Warning'],
  ] satisfies [number, string][]),
  ...([
    [30, 'Attention'],
    [60, 'Planning'],
  ] satisfies [number, string][]),
]
export const levelOf = (left: number) => LEVELS.find(([most]) => left <= most)?.[1] ?? 'Advance notification'

/** "30, 7 and 1" as whole numbers; null when something else than numbers was typed */
export function daysOf(typed: string): number[] | null {
  const parts = typed.split(/[\s,;،]+/).filter(Boolean)
  return parts.every(x => /^[0-9]{1,3}$/.test(x)) ? parts.map(Number) : null
}

/** Suspended duty that no guarantee in the same currency covers */
export const uncovered = (m: Pick<Money, 'suspended' | 'guarantee_used' | 'guarantee_expired'>) =>
  Math.max(0, minus(m.suspended, [m.guarantee_used, -m.guarantee_expired]))

export const lineName = (l: { declaration_no: string | null; line_no: number; item_code: string | null }) =>
  `${l.declaration_no || '—'} / ${l.line_no}${l.item_code ? ` · ${l.item_code}` : ''}`

export const money = (n?: number | string | null) =>
  (Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

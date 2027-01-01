// Proofs of origin and the results of agreements as the database gives them, with the words of their codes.
import type { Answer, Check, Mark } from './questions'

type Opt = { value: string; label: string }

export type Outcome = 'QUALIFIED' | 'CONDITIONAL' | 'PENDING_EVIDENCE' | 'NOT_QUALIFIED' | 'NOT_ASSESSED'
export type ProofState =
  | Exclude<Outcome, 'PENDING_EVIDENCE' | 'NOT_ASSESSED'>
  | ('UNDER_REVIEW' | 'EXPIRED' | 'SUSPENDED' | 'REVOKED' | 'REPLACED')
export type ProofLine = {
  item_code: string
  quantity: number
  uom: string
  lot_no: string | null
  consumption_id: number | null
  determination_id: number | null
}
export type Proof = {
  id: string
  direction: 'ISSUED' | 'RECEIVED'
  kind: string
  proof_no: string
  scheme_code: string | null
  origin_country: string
  authority: string | null
  exporter: string | null
  manufacturer: string | null
  importer: string | null
  invoice_ref: string | null
  shipment_ref: string | null
  issued_on: string
  valid_until: string | null
  status: 'DRAFT' | 'CONFIRMED' | 'SUSPENDED' | 'REVOKED' | 'REPLACED'
  verified_ref: string | null
  replaces_id: string | null
  replaces_no: string | null
  note: string | null
  reason: string | null
  state: ProofState
  days_left: number | null
  prepared_by: string | null
  confirmed_by: string | null
  lines: ProofLine[]
  answers: Answer[]
  checks: Check[]
} & Record<Mark, boolean> & { third_party: string | null }
export type ExportUse = {
  consumption_id: number
  item_code: string
  quantity: number
  uom: string
  as_of: string
  declaration_no: string | null
}
export type Lot = {
  item_code: string
  lot_no: string
  quantity: number
  origin_country: string | null
  origin_basis: string
  proven: boolean
}
export type Home = {
  on: boolean
  schemes: { scheme_code: string; short: string | null; name: string; marks: Record<Mark, boolean | null> }[]
  exports: ExportUse[]
  lots: Lot[]
  proofs: Proof[]
}
export type RuleResult = {
  rule_code: string
  group_code: string
  /** '*' always applies; of the other sets one whole set is enough */
  rule_set: string
  /** EQUALS: made under the customs regime that group_code names */
  measure: 'MIN_PCT' | 'MAX_PCT' | 'EQUALS'
  basis?: 'VALUE' | 'QUANTITY' | null
  actual_pct: number | null
  threshold: number | null
  passed: boolean
  provisional: boolean
  protocol_version?: Version | null
  requirement?: string | null
  excludes?: string | null
  condition?: string | null
}
export type Version = 'ORIGINAL' | 'REVISED'
export type AgreementResult = {
  scheme_code: string
  short: string | null
  name: string
  state: Outcome
  why?: string
  rules: RuleResult[]
  source?: { law: string; url: string | null; confirmed_on: string | null } | null
}
export type Comparison = {
  unknown: { item_code: string; lot_no: string; qty: number }[]
  agreements: AgreementResult[]
}

const MET = new Map([
  [true, 'YES'],
  [false, 'NO'],
])
const ruleColumns = (r: Partial<RuleResult>) => ({
  ...{ RULE: r.rule_code, VERSION: r.protocol_version, GROUP: r.group_code, MEASURE: r.measure },
  ...{ ACTUAL: r.actual_pct, LIMIT: r.threshold, 'RULE MET': r.passed === undefined ? undefined : MET.get(r.passed) },
  ...{ 'WORK REQUIRED': r.requirement, 'NOT IN THE TOLERANCE': r.excludes, CONDITION: r.condition },
})
/** One row per agreement and rule of a check, for a spreadsheet */
export const checkFile = (about: Record<string, unknown>, r: Comparison) =>
  r.agreements.flatMap(a =>
    (a.rules.length ? a.rules : [{}]).map(rule => ({
      ...about,
      ...{ AGREEMENT: a.short || a.scheme_code, RESULT: outcomeName(a.state), WHY: a.why, ...ruleColumns(rule) },
      ...{ 'LEGAL SOURCE': a.source?.law, 'CONFIRMED ON': a.source?.confirmed_on },
    })),
  )

export const DIRECTIONS: Opt[] = [
  { value: 'ISSUED', label: 'Issued for an export' },
  { value: 'RECEIVED', label: 'Received with an import' },
]
export const KINDS: Opt[] = [
  { value: 'CERTIFICATE', label: 'Certificate of origin' },
  { value: 'MOVEMENT_CERTIFICATE', label: 'Movement certificate' },
  { value: 'ORIGIN_DECLARATION', label: 'Origin declaration' },
  { value: 'INVOICE_DECLARATION', label: 'Invoice declaration' },
  { value: 'SUPPLIER_DECLARATION', label: 'Supplier declaration' },
  { value: 'LONG_TERM_DECLARATION', label: 'Long-term supplier declaration' },
  { value: 'MANUFACTURER_DECLARATION', label: 'Manufacturer declaration' },
  { value: 'OTHER', label: 'Other proof' },
]
const STATES: Record<Outcome | ProofState, string> = {
  QUALIFIED: 'Rule met',
  CONDITIONAL: 'Met with a condition',
  PENDING_EVIDENCE: 'Evidence missing',
  NOT_QUALIFIED: 'Rule not met',
  NOT_ASSESSED: 'Not assessed',
  UNDER_REVIEW: 'Under review',
  EXPIRED: 'Expired',
  SUSPENDED: 'Suspended',
  REVOKED: 'Revoked',
  REPLACED: 'Replaced',
}
export const labelIn = (list: Opt[], value: string | null) => list.find(x => x.value === value)?.label || value || '—'

const PAPER = { QUALIFIED: 'Verified', CONDITIONAL: 'Not verified yet' } as Partial<Record<ProofState, string>>
/** What the state of an agreement is called */
export const outcomeName = (state: Outcome) => STATES[state]
/** What the state of a proof is called. Behind a received paper or a non-preferential one there is no rule: it was verified, or not yet. */
export const stateName = (p: Pick<Proof, 'direction' | 'scheme_code' | 'state'>) =>
  (p.direction === 'RECEIVED' || !p.scheme_code ? PAPER[p.state] : undefined) || STATES[p.state]

/** The short name of an agreement; its code when it has none */
export const shortName = (schemes: { scheme_code: string; short: string | null }[], code: string) =>
  schemes.find(s => s.scheme_code === code)?.short || code

/** An agreement with several sets of rules is met by one whole set */
export const hasAlternatives = (rules: Pick<RuleResult, 'rule_set'>[]) =>
  new Set(rules.map(r => r.rule_set).filter(set => set !== '*')).size > 1

export type Step = {
  action: 'CONFIRM' | 'VERIFY' | 'SUSPEND' | 'RESUME' | 'REVOKE'
  label: string
  from: Proof['status'][]
  asks: 'nothing' | 'reference' | 'reason'
}
const STEPS: Step[] = [
  { action: 'CONFIRM', label: 'CONFIRM', from: ['DRAFT'], asks: 'nothing' },
  { action: 'VERIFY', label: 'AUTHORITY ANSWERED', from: ['CONFIRMED'], asks: 'reference' },
  { action: 'SUSPEND', label: 'SUSPEND', from: ['CONFIRMED'], asks: 'reason' },
  { action: 'RESUME', label: 'RESUME', from: ['SUSPENDED'], asks: 'reason' },
  { action: 'REVOKE', label: 'REVOKE', from: ['DRAFT', 'CONFIRMED', 'SUSPENDED'], asks: 'reason' },
]
export const stepsFor = (p: Pick<Proof, 'status'>) => STEPS.filter(s => s.from.includes(p.status))

/** Days before the last day from which the page warns. A choice of this page, not of a law. */
const WARN_DAYS = 30
/** Confirmed proofs that end soon, the first one to end on top */
export const endingSoon = (proofs: Proof[]) =>
  proofs
    .filter(p => p.status === 'CONFIRMED' && p.days_left !== null && p.days_left >= 0 && p.days_left <= WARN_DAYS)
    .sort((a, b) => Number(a.days_left) - Number(b.days_left))

/** name: the goods of a stored line, also when its export or lot is no longer offered */
export type LineForm = { id: number; key: string; name: string; quantity: string; ex_works: string }
type Text =
  | ('id' | 'kind' | 'proof_no' | 'scheme_code' | 'origin_country' | 'authority' | 'exporter' | 'manufacturer')
  | ('importer' | 'invoice_ref' | 'shipment_ref' | 'issued_on' | 'valid_until' | 'replaces_id' | 'note' | 'third_party')
export type ProofForm = Record<Text, string> &
  Record<Mark, boolean> & { direction: Proof['direction']; lines: LineForm[] }

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const lineKey = (l: Pick<ProofLine, 'consumption_id' | 'item_code' | 'lot_no'>) =>
  l.consumption_id ? String(l.consumption_id) : `${l.item_code}|${l.lot_no}`

/** A proof as its window shows it; without one, an empty one of today */
export const proofForm = (p: Partial<Proof>, today: string): ProofForm => ({
  direction: p.direction || 'ISSUED',
  ...{ id: text(p.id), kind: p.kind || 'CERTIFICATE', proof_no: text(p.proof_no), scheme_code: text(p.scheme_code) },
  ...{ origin_country: text(p.origin_country), authority: text(p.authority), exporter: text(p.exporter) },
  ...{ manufacturer: text(p.manufacturer), importer: text(p.importer), invoice_ref: text(p.invoice_ref) },
  ...{ shipment_ref: text(p.shipment_ref), issued_on: p.issued_on || today, valid_until: text(p.valid_until) },
  ...{ replaces_id: text(p.replaces_id), note: text(p.note), third_party: text(p.third_party) },
  ...{ third_party_invoice: !!p.third_party_invoice, triangular_trade: !!p.triangular_trade },
  issued_afterwards: !!p.issued_afterwards,
  // the ex-works value belongs to the check, which is made again with every save
  lines: (p.lines || []).map((l, i) => ({
    ...{ id: i + 1, key: lineKey(l), name: [l.item_code, l.lot_no].filter(Boolean).join(' · ') },
    ...{ quantity: text(l.quantity), ex_works: '' },
  })),
})
export const withLine = (f: ProofForm): ProofForm => ({
  ...f,
  lines: [
    ...f.lines,
    { id: 1 + Math.max(0, ...f.lines.map(l => l.id)), key: '', name: '', quantity: '', ex_works: '' },
  ],
})
/** The proof as the database takes it: an export by its number, a lot by its goods and its own number */
export const proofPayload = (f: ProofForm) => ({
  ...f,
  lines: f.lines.map(l => {
    if (f.direction === 'ISSUED') return { consumption_id: l.key, quantity: l.quantity, ex_works: l.ex_works }
    const cut = l.key.indexOf('|')
    return { item_code: l.key.slice(0, Math.max(cut, 0)), lot_no: l.key.slice(cut + 1), quantity: l.quantity }
  }),
})

export const qty = (n?: number | null) =>
  n === null || n === undefined ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 6 })
const exportName = (e: ExportUse) => `${e.item_code} · ${qty(e.quantity)} ${e.uom} · ${e.declaration_no || e.as_of}`

/** The exports or the lots a line can name */
export const choices = (home: Home, direction: Proof['direction']): Opt[] =>
  direction === 'ISSUED'
    ? home.exports.map(e => ({ value: String(e.consumption_id), label: exportName(e) }))
    : home.lots.map(l => ({
        value: `${l.item_code}|${l.lot_no}`,
        label: `${l.item_code} · ${l.lot_no} · ${qty(l.quantity)}`,
      }))

/** What a line can name; its stored choice stays among them when the newest ones no longer hold it */
export function choicesFor(home: Home, direction: Proof['direction'], l: LineForm): Opt[] {
  const list = choices(home, direction)
  return !l.name || list.some(o => o.value === l.key) ? list : [{ value: l.key, label: l.name }, ...list]
}

/** The rows of the file of the register: one per line of goods */
export const registerFile = (proofs: Proof[]) =>
  proofs.flatMap(p =>
    p.lines.map(l => ({
      ...{
        NUMBER: p.proof_no,
        DIRECTION: p.direction,
        KIND: p.kind,
        AGREEMENT: p.scheme_code,
        ORIGIN: p.origin_country,
      },
      ...{ AUTHORITY: p.authority, EXPORTER: p.exporter, MANUFACTURER: p.manufacturer, IMPORTER: p.importer },
      ...{ INVOICE: p.invoice_ref, SHIPMENT: p.shipment_ref, ISSUED: p.issued_on, 'LAST DAY': p.valid_until },
      ...{ STATE: p.state, 'ANSWER OF THE AUTHORITY': p.verified_ref, CODE: l.item_code, LOT: l.lot_no },
      ...{ QUANTITY: l.quantity, UNIT: l.uom, 'ORIGIN CHECK': l.determination_id },
    })),
  )

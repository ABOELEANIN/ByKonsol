// The compliance register, the case files of disputes, findings and corrective actions (docs/adr/0109).
import type { FieldSpec, Values } from '@/features/customs/fields'
import { dayPage, DEADLINES } from '@/features/steps/parts'
import { todayIso } from '@/shared/lib/format'

type Text = string | null
export const TABS = ['REGISTER', 'DISPUTES', 'FINDINGS', 'MANDATES'] as const
export type Tab = (typeof TABS)[number]
export type Point = {
  kind: string
  what: Text
  detail: string
  due: Text
  amount: number | null
  currency: Text
  of: Text
  shipment_id: Text
  shipment: Text
}
export type Step = { id: string; stage: string; on: string; reference: Text; note: Text; by: Text }
export type Dispute = {
  id: string
  no: string
  shipment_id: Text
  shipment: Text
  declaration: Text
  line: Text
  declaration_no: Text
  line_no: number | null
  about: string
  subject: string
  our_position: Text
  customs_position: Text
  legal_basis: Text
  amount: number | null
  currency: Text
  final_amount: number | null
  opened_on: string
  reference: Text
  appeal_until: Text
  responsible: Text
  person: Text
  stage: string
  status: string
  closed_on: Text
  outcome: Text
  steps: Step[]
}
export type Finding = {
  id: string
  kind: string
  parent: Text
  about: string
  title: string
  found_by: string
  found_on: string
  reference: Text
  legal_basis: Text
  declaration: Text
  declaration_no: Text
  amount: number | null
  currency: Text
  responsible: string
  person: Text
  due_on: string
  note: Text
  done_on: Text
  done_how: Text
}
export type Mandate = {
  id: string
  broker: string
  name: Text
  no: string
  from: string
  until: Text
  note: Text
}
type Broker = { id: string; name: Text; open: boolean }
type Declaration = { id: string; no: string; lines: { id: string; line: number; item: Text }[] | null }
export type Home = {
  may: boolean
  today: string
  people: { id: string; name: string }[]
  rows: Point[]
  disputes: Dispute[]
  findings: Finding[]
  declarations: Declaration[]
  mandates: Mandate[]
  /** Customs brokers of the organization; open: one works on a shipment or a declaration now */
  brokers: Broker[]
}

const choices = (words: Record<string, string>) => Object.entries(words).map(([value, label]) => ({ value, label }))

/** The sixteen kinds of the register, in the order the owner gave them */
export const KINDS: Record<string, string> = {
  ...{ LICENCE: 'Licences and registrations', PERMIT: 'Permits and approvals', GUARANTEE: 'Guarantees' },
  ...{ OBLIGATION: 'Outstanding obligations', RECONCILIATION: 'Overdue reconciliation' },
  ...{ CLASSIFICATION: 'Unsupported HS codes', ORIGIN: 'Missing proof of origin' },
  ...{ VALUATION: 'Differences in customs value', MOVEMENT: 'Movements without a release' },
  ...{ EXIT: 'Missing exit evidence', TEMPORARY: 'Unsettled temporary releases' },
  ...{ DRAWBACK: 'Drawback not claimed', INSPECTION: 'Inspection findings', DISPUTE: 'Disputes with customs' },
  ...{ VIOLATION: 'Violations', ACTION: 'Corrective actions' },
}
export const ABOUT: Record<string, string> = {
  ...{ HS_CODE: 'HS code', VALUE: 'Customs value', ORIGIN: 'Country of origin', QUANTITY: 'Quantity' },
  ...{ TREATMENT: 'Customs treatment', PENALTY: 'Penalty', OTHER: 'Another point' },
}
export const FOUND_ABOUT: Record<string, string> = {
  ...{ HS_CODE: 'HS code', VALUE: 'Customs value', ORIGIN: 'Country of origin', QUANTITY: 'Quantity' },
  ...{ MOVEMENT: 'Movement of goods', DOCUMENTS: 'Documents', RECORDS: 'Books and records' },
  ...{ LICENCE: 'Licence', DEADLINE: 'Missed last day', OTHER: 'Another point' },
}
export const STAGES: Record<string, string> = {
  ...{ OPEN: 'Open', OBJECTED: 'Objection filed', REVIEW: 'Under review by customs', APPEALED: 'Appeal filed' },
  ...{ COURT: 'In court', NOTE: 'Note or evidence', REOPENED: 'Opened again' },
  ...{ WON: 'Decided for us', LOST: 'Decided against us', SETTLED: 'Settled' },
}
export const FOUND_KINDS: Record<string, string> = {
  ...{ FINDING: 'Finding', VIOLATION: 'Violation', ACTION: 'Corrective action' },
}
export const FOUND_BY: Record<string, string> = {
  ...{ CUSTOMS: 'Customs', AUTHORITY: 'Another authority', INTERNAL: 'Our own check', AUDITOR: 'Auditor' },
}

// ---------- the register ----------
const DETAILS: Record<string, string> = {
  PAYABLE: 'Duties and taxes are not settled',
  NO_DECISION: 'No approved decision about the HS code',
  OTHER_CODE: 'The declaration has another HS code than the approved decision',
  DECISION_ENDED: 'The decision about the HS code has expired',
  CUSTOMS_CODE: 'Customs accepted another HS code and nobody has decided about it',
  NO_PROOF: 'A preference was used without a confirmed proof of origin',
  VALUE_DIFFERS: 'The valuation and the declaration show different values',
  CUSTOMS_VALUE: 'Customs accepted another value than the declared one',
  NOT_RELEASED: 'The goods are in the warehouse before customs released them',
  COUNT_DIFFERS: 'A stock count shows a difference without a decision',
  NO_EVIDENCE: 'The goods left the country and the exit evidence is missing',
  NOT_CLAIMED: 'An amount can still be claimed back',
  FAILED_INSPECTION: 'The inspection failed and the shipment is not cleared',
  NO_MANDATE: 'The customs broker works without a mandate that counts today',
  INDUSTRIAL: 'Dispute with the Industrial Control Authority',
}
/** What is wrong, in one line */
export function detailOf({ detail }: Pick<Point, 'detail'>): string {
  const [head, code = ''] = detail.split(' ')
  if (head === 'DAY') return DEADLINES.find(d => d.value === code)?.label ?? code
  if (head === 'FINDING') return FOUND_ABOUT[code] ?? code
  if (head === 'STAGE') return STAGES[code] ?? code
  return DETAILS[detail] ?? detail
}
const PAGES: Record<string, string> = {
  ...{ PAYABLE: '/customs/obligations', INDUSTRIAL: '/customs/ica', COUNT_DIFFERS: '/customs/warehouses?tab=COUNTS' },
  ...{ NO_DECISION: '/customs/finance', OTHER_CODE: '/customs/finance', DECISION_ENDED: '/customs/finance' },
  ...{ NO_PROOF: '/customs/origin', NOT_CLAIMED: '/customs/claims?tab=DRAWBACK' },
}
/** The tab of this page where the point is settled, when it has no page of its own */
export const tabOf = (detail: string): Tab =>
  detail.endsWith('MANDATE') ? 'MANDATES' : detail.startsWith('STAGE') ? 'DISPUTES' : 'FINDINGS'
/** The page where the point is settled; null when that is this page */
export function pageOf({ detail, shipment_id, of }: Pick<Point, 'detail' | 'shipment_id' | 'of'>): string | null {
  const [head, code = ''] = detail.split(' ')
  if (tabOf(detail) === 'MANDATES') return null
  if (head === 'DAY') return dayPage(code)
  if (head === 'FINDING' || head === 'STAGE') return null
  if (detail === 'VALUE_DIFFERS') return `/customs/finance?declaration=${of}`
  return PAGES[detail] ?? (shipment_id ? `/shipments/${shipment_id}` : '/customs')
}
export const countsOf = (rows: Point[], today: string) =>
  Object.entries(KINDS).map(([kind, name]) => {
    const own = rows.filter(r => r.kind === kind)
    return { kind, name, all: own.length, late: own.filter(r => r.due && r.due < today).length }
  })

// ---------- forms ----------
const said = (x: unknown) => (x === null || x === undefined ? '' : String(x))
const formOf = (row: object | undefined, empty: Values): Values => ({
  ...empty,
  ...Object.fromEntries(
    Object.entries(row ?? {})
      .filter(([k]) => k in empty)
      .map(([k, v]) => [k, said(v)]),
  ),
})
const person = (home: Home) => home.people.map(p => ({ value: p.id, label: p.name }))
const declarations = (home: Home) => home.declarations.map(d => ({ value: d.id, label: d.no }))

export const disputeForm = (d?: Dispute): Values =>
  formOf(d, {
    ...{ id: crypto.randomUUID(), declaration: '', line: '', about: 'HS_CODE', subject: '', our_position: '' },
    ...{ customs_position: '', legal_basis: '', amount: '', currency: '', opened_on: todayIso(), reference: '' },
    ...{ appeal_until: '', responsible: '' },
  })
const AMOUNT: FieldSpec[] = [
  { key: 'amount', label: 'AMOUNT', kind: 'number' },
  { key: 'currency', label: 'CURRENCY', max: 3, hint: 'Empty: currency of customs', when: v => !!v.amount },
]
export const disputeFields = (v: Values, home: Home): FieldSpec[] => {
  const lines = home.declarations.find(d => d.id === v.declaration)?.lines ?? []
  return [
    { key: 'declaration', label: 'DECLARATION NO', kind: 'choice', none: '— select —', options: declarations(home) },
    {
      ...{ key: 'line', label: 'LINE', kind: 'choice', none: 'All lines', when: () => lines.length > 0 },
      options: lines.map(l => ({ value: l.id, label: [l.line, l.item].filter(Boolean).join(' · ') })),
    },
    { key: 'about', label: 'ABOUT', kind: 'choice', required: true, options: choices(ABOUT) },
    { key: 'subject', label: 'SUBJECT', required: true, max: 1000 },
    { key: 'our_position', label: 'OUR POSITION', kind: 'long', max: 4000 },
    { key: 'customs_position', label: 'POSITION OF CUSTOMS', kind: 'long', max: 4000 },
    { key: 'legal_basis', label: 'LEGAL BASIS', max: 2000 },
    ...AMOUNT.map(f => (f.key === 'amount' ? { ...f, label: 'DISPUTED AMOUNT' } : f)),
    { key: 'opened_on', label: 'OPENED ON', kind: 'day', required: true },
    { key: 'reference', label: 'REFERENCE' },
    { key: 'appeal_until', label: 'LAST DAY TO APPEAL', kind: 'day' },
    { key: 'responsible', label: 'RESPONSIBLE', kind: 'choice', none: '— select —', options: person(home) },
  ]
}
/** What can happen next: an open case goes on or ends, a closed one is opened again */
export const stepForm = (d: Dispute): Values => ({
  ...{ id: crypto.randomUUID(), dispute: d.id, status: d.status, stage: d.status === 'OPEN' ? 'OBJECTED' : 'REOPENED' },
  ...{ on: todayIso(), reference: '', note: '', final_amount: '' },
})
const ENDS = ['WON', 'LOST', 'SETTLED']
export const stepFields = (v: Values): FieldSpec[] => {
  const may = v.status === 'OPEN' ? ['OBJECTED', 'REVIEW', 'APPEALED', 'COURT', 'NOTE', ...ENDS] : ['REOPENED', 'NOTE']
  return [
    {
      key: 'stage',
      label: 'STEP',
      kind: 'choice',
      required: true,
      options: may.map(x => ({ value: x, label: STAGES[x] })),
    },
    { key: 'on', label: 'DAY', kind: 'day', required: true },
    { key: 'reference', label: 'REFERENCE', required: ['OBJECTED', 'APPEALED', 'COURT'].includes(v.stage) },
    { key: 'final_amount', label: 'FINAL AMOUNT', kind: 'number', when: x => ENDS.includes(x.stage) },
    {
      ...{ key: 'note', label: 'NOTE', kind: 'long', max: 2000 },
      required: ['NOTE', 'REOPENED', ...ENDS].includes(v.stage),
    },
  ]
}

/** A finding, a violation, or an action; an action of a finding takes over what the finding is about */
export const findingForm = (f?: Finding, of?: Finding): Values =>
  formOf(f, {
    ...{ id: crypto.randomUUID(), kind: of ? 'ACTION' : 'FINDING', parent: of?.id ?? '', about: of?.about ?? 'OTHER' },
    ...{ title: '', found_by: of?.found_by ?? 'INTERNAL', found_on: todayIso(), reference: '', legal_basis: '' },
    ...{ declaration: of?.declaration ?? '', amount: '', currency: '', responsible: '', due_on: '', note: '' },
  })
export const findingFields = (v: Values, home: Home): FieldSpec[] => [
  {
    ...{ key: 'kind', label: 'KIND', kind: 'choice', required: true, options: choices(FOUND_KINDS) },
    when: x => !x.parent && !home.findings.some(f => f.id === x.id),
  },
  { key: 'title', label: v.kind === 'ACTION' ? 'WHAT HAS TO BE DONE' : 'WHAT WAS FOUND', required: true, max: 500 },
  { key: 'about', label: 'ABOUT', kind: 'choice', required: true, options: choices(FOUND_ABOUT) },
  { key: 'found_by', label: 'FOUND BY', kind: 'choice', required: true, options: choices(FOUND_BY) },
  { key: 'found_on', label: 'DAY', kind: 'day', required: true },
  {
    key: 'responsible',
    label: 'RESPONSIBLE',
    kind: 'choice',
    required: true,
    none: '— select —',
    options: person(home),
  },
  { key: 'due_on', label: 'LAST DAY', kind: 'day', required: true },
  { key: 'declaration', label: 'DECLARATION NO', kind: 'choice', none: '— none —', options: declarations(home) },
  { key: 'reference', label: 'REFERENCE' },
  { key: 'legal_basis', label: 'LEGAL BASIS', max: 2000 },
  ...AMOUNT.map(f => (f.key === 'amount' && v.kind === 'VIOLATION' ? { ...f, label: 'PENALTY' } : f)),
  { key: 'note', label: 'NOTE', kind: 'long', max: 2000 },
]
/** The mandate of a customs broker; a new one for the next period follows the one before it */
export const mandateForm = (x?: Mandate, broker = ''): Values =>
  formOf(x, { id: crypto.randomUUID(), broker, no: '', from: todayIso(), until: '', note: '' })
export const mandateFields = (home: Home): FieldSpec[] => [
  {
    ...{ key: 'broker', label: 'CUSTOMS BROKER', kind: 'choice', required: true, none: '— select —' },
    options: home.brokers.map(b => ({ value: b.id, label: b.name ?? b.id })),
  },
  { key: 'no', label: 'NUMBER OF THE MANDATE', required: true, max: 100 },
  { key: 'from', label: 'FIRST DAY', kind: 'day', required: true },
  { key: 'until', label: 'LAST DAY', kind: 'day', hint: 'Empty: until it is taken back' },
  { key: 'note', label: 'NOTE', kind: 'long', max: 1000 },
]
/** Whether the mandate counts today, comes later or is over */
export const mandateState = (x: Pick<Mandate, 'from' | 'until'>, today: string): 'LATER' | 'OVER' | 'VALID' =>
  x.from > today ? 'LATER' : x.until && x.until < today ? 'OVER' : 'VALID'
/** The customs brokers that work now without a mandate that counts today */
export const withoutMandate = (home: Home) =>
  home.brokers.filter(
    b => b.open && !home.mandates.some(x => x.broker === b.id && mandateState(x, home.today) === 'VALID'),
  )
export const doneForm = (f: Finding): Values => ({ id: f.id, on: todayIso(), how: '' })
export const DONE_FIELDS: FieldSpec[] = [
  { key: 'on', label: 'DAY', kind: 'day', required: true },
  { key: 'how', label: 'WHAT WAS DONE', kind: 'long', required: true, max: 1000 },
]
/** Findings and violations, each with its actions below it */
export const withActions = (rows: Finding[]): Finding[] =>
  rows.filter(f => !f.parent).flatMap(f => [f, ...rows.filter(x => x.parent === f.id)])

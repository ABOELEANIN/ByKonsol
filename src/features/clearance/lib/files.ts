// A customs file as the database gives it, and what a person can do with it now.
import type { FieldSpec, Values } from '@/features/customs/fields'
import type { Opt } from '@/features/industrial/parts'
import type { Paper } from '@/shared/lib/papers'
import type { Check } from './checks'
import type { Permit, Transfer } from './permit'
import type { Whole } from './whole'
import { PLACES, PURPOSES, ROUTES, STAGES, USES } from './words'

export type State =
  'QUESTION' | 'REVIEW' | 'PREPARE' | 'READY' | 'SUBMITTED' | 'REGISTERED' | 'RELEASED' | 'LEFT' | 'CLOSED'
export type Verdict = 'ALLOWED' | 'CONDITIONAL' | 'PROHIBITED' | 'OUT' | 'PENDING'
export type Listed = {
  id: string
  shipment_id: string
  reference: string
  /** The number of the whole file, above its parts */
  no: string | null
  part_no: number
  parts: number
  /** Declarations of the shipment, how many are released, and whether goods are left without one */
  declared: number
  released: number
  goods_left: boolean
  /** Declarations of which nobody has said to which part they belong */
  unplaced: number
  flow: string
  mode: string | null
  route: string | null
  /** How the goods go through customs, and why they leave when it is no normal sale */
  procedure?: string | null
  scenario?: string | null
  purpose: string | null
  verdict: Verdict | null
  state: State
  holds: number
  opened_on: string
  days: number
  eta: string | null
  due_on: string | null
  owner: string | null
  office: string | null
  next: string | null
  open_items: number
}
export type Home = {
  organization: string
  may_approve: boolean
  may_prepare: boolean
  people: { id: string; name: string }[]
  files: Listed[]
}
export type Source = {
  code: string
  regulation: string
  article: string | null
  says: string
  url: string | null
  evidence: string
  status: string
}
type Rule = { code: string; regime: string | null; built: 'LEDGER' | 'COUNT' | 'FILE'; sources: Source[] }
export type Route = Rule & { needs_earlier: boolean; fits: Partial<Record<string, Verdict>> }
export type RuleRow = Rule & { direction: string; version: number; modules: string[]; fits: Route['fits'] }
export type Item = {
  id: number
  step: string
  kind: 'DOC' | 'TASK'
  stage: string
  only_when: boolean
  who: string
  status: 'OPEN' | 'DONE' | 'NOT_NEEDED'
  reference: string | null
  valid_until: string | null
  note: string | null
  by: string | null
  on: string | null
}
export type Happened = {
  id: number
  kind: string
  on: string
  reference: string | null
  packages: number | null
  note: string | null
  takes_back: number | null
  by: string | null
  back: boolean
}
/** A step that the customs broker reported: its word, not a fact of the file */
export type Report = {
  id: number
  code: string
  on: string
  reference: string | null
  note: string | null
  broker: string
  job: string
}
export type CustomsFile = {
  state: State
  facts: {
    submitted: boolean
    registered: boolean
    released: boolean
    released_packages: number | null
    left_customs: boolean
    left_packages: number | null
    holds: number
  }
  /** The capacity of the shipment, and the purposes it proposes */
  capacity?: { code: string; purposes: string[] } | null
  /** Why the goods leave, when Logistics said that it is no normal sale; `left_out`: the route taken before does not fit */
  scenario?: { code: string; purpose: string; confirmed: boolean; left_out: boolean } | null
  procedure?: { code: string; confirmed: boolean } | null
  /** Only when a zone is on one side of the movement */
  permit?: Permit | null
  /** Only for goods that go from one zone to another */
  transfer?: Transfer | null
  /** The whole file of the shipment, above its parts */
  whole?: Whole | null
  checks: Check[]
  routes: Route[]
  file: {
    id: string
    shipment_id: string
    reference: string
    part_no: number
    covers: string | null
    from_place: string | null
    to_place: string | null
    use_code: string | null
    earlier: boolean | null
    earlier_ref: string | null
    purpose: string | null
    route: string | null
    verdict: Verdict | null
    rules: { sources: Source[] } | null
    regime: string | null
    built: 'LEDGER' | 'COUNT' | 'FILE' | null
    owner_id: string | null
    due_on: string | null
    ready_at: string | null
  }
  items: Item[]
  events: Happened[]
  reports: Report[]
  declarations: { id: string; no: string | null; type: string; regime: string; status: string; fits: boolean }[]
  rules_changed: boolean
  modules: { code: string; on: boolean; applies: boolean }[]
  papers: Paper[]
}

const STATES: Record<State, string> = {
  QUESTION: 'Answer the first question',
  REVIEW: 'Waits for a legal review',
  PREPARE: 'Papers before the declaration',
  READY: 'Ready for the declaration',
  SUBMITTED: 'Declaration sent',
  REGISTERED: 'Registered by customs',
  RELEASED: 'Released by customs',
  LEFT: 'Left customs',
  CLOSED: 'File closed',
}
export const stateName = (state: State) => STATES[state]

const HAPPENED: Record<string, string> = {
  SUBMITTED: 'Declaration sent',
  REGISTERED: 'Registered by customs',
  HOLD: 'Held by an authority',
  HOLD_OVER: 'Hold is over',
  INSPECTED: 'Goods inspected',
  ASSESSED: 'Duty and taxes fixed by customs',
  RELEASED: 'Released by customs',
  LEFT: 'Goods left customs',
  CANCELLED: 'Declaration cancelled',
}
const DECIDED: Record<string, string> = {
  OPENED: 'File opened',
  ANSWERED: 'Movement changed',
  CHOSEN: 'Route chosen',
  PERMIT: 'Permit of the zone entered',
  REVIEW_ASKED: 'Legal review asked for',
  REVIEW_AGREED: 'Reviewer agreed',
  REVIEW_REFUSED: 'Reviewer refused',
  READY: 'Ready for the declaration',
  NOT_READY: 'Not ready any more',
  SPLIT: 'New part opened',
  CLOSED: 'File closed',
  REOPENED: 'Opened again',
  TAKEN_BACK: 'Line taken back',
}
export const eventName = (kind: string) => HAPPENED[kind] ?? DECIDED[kind] ?? kind
export const isFact = (kind: string) => kind in HAPPENED && kind !== 'CANCELLED'

const optionsOf = (words: Record<string, string>): Opt[] =>
  Object.entries(words).map(([value, label]) => ({ value, label }))
const YES_NO: Opt[] = [
  { value: 'false', label: 'No' },
  { value: 'true', label: 'Yes' },
]
const isYes = (v: Values) => v.earlier === 'true'

/** The first question: where are the goods now, where are they going, and what will happen to them? */
export const movementFields = (people: Home['people'], parts: boolean): FieldSpec[] => [
  { key: 'from_place', label: 'WHERE ARE THE GOODS NOW', kind: 'choice', required: true, options: optionsOf(PLACES) },
  { key: 'to_place', label: 'WHERE ARE THEY GOING', kind: 'choice', required: true, options: optionsOf(PLACES) },
  { key: 'use_code', label: 'WHAT WILL HAPPEN TO THEM', kind: 'choice', required: true, options: optionsOf(USES) },
  { key: 'earlier', label: 'IS THERE AN EARLIER DECLARATION', kind: 'choice', options: YES_NO, none: 'Not known' },
  { key: 'earlier_ref', label: 'NUMBER OF THE EARLIER DECLARATION', required: true, when: isYes },
  {
    key: 'owner_id',
    label: 'WHO FOLLOWS THIS FILE',
    kind: 'choice',
    options: people.map(p => ({ value: p.id, label: p.name })),
    none: 'Nobody yet',
  },
  { key: 'due_on', label: 'TO BE DONE BY', kind: 'day' },
  ...(parts ? [{ key: 'covers', label: 'GOODS OF THIS PART', max: 500 }] : []),
]
export const movementOf = ({ file: f }: CustomsFile): Values => ({
  id: f.id,
  from_place: f.from_place ?? '',
  to_place: f.to_place ?? '',
  use_code: f.use_code ?? '',
  earlier: f.earlier === null ? '' : String(f.earlier),
  earlier_ref: f.earlier_ref ?? '',
  owner_id: f.owner_id ?? '',
  due_on: f.due_on ?? '',
  covers: f.covers ?? '',
})
/** An answer that was not given is unknown, never no */
export const sentMovement = (v: Values) => ({
  ...v,
  earlier: v.earlier ? v.earlier === 'true' : null,
  earlier_ref: isYes(v) ? v.earlier_ref : '',
})

const BEST: Verdict[] = ['ALLOWED', 'CONDITIONAL', 'PENDING', 'OUT', 'PROHIBITED']
/** The purposes a route can serve, the plain ones first. What the rules do not know waits for a review. */
const purposesOf = (route: Route) =>
  Object.entries(route.fits)
    .flatMap(([code, verdict]) => (verdict ? [{ code, verdict }] : []))
    .filter(p => BEST.indexOf(p.verdict) < 3)
    .sort((a, b) => BEST.indexOf(a.verdict) - BEST.indexOf(b.verdict) || a.code.localeCompare(b.code))
/** Transit and storage have no purpose of their own in the rules: every purpose is offered, and waits for a review */
export const purposeOptions = (route: Route): { code: string; verdict: Verdict }[] => {
  const known = purposesOf(route)
  if (known.length || Object.keys(route.fits).length || route.needs_earlier) return known
  return Object.keys(PURPOSES).map(code => ({ code, verdict: 'PENDING' }))
}

const proposed = (f: CustomsFile) => [...(f.scenario ? [f.scenario.purpose] : []), ...(f.capacity?.purposes ?? [])]
/** The purpose a route opens with: the one that was taken, else the one of the export scenario, else the first one of the capacity */
export const firstPurpose = (f: CustomsFile, route: string, options: { code: string }[]) =>
  f.file.route === route ? f.file.purpose : (proposed(f).find(p => options.some(o => o.code === p)) ?? null)

/** Another route or purpose can be taken until a second person says that the file is ready */
export const routeOpen = (f: CustomsFile['file'], route: string, purpose: string | null) =>
  !f.ready_at && (f.route !== route || f.purpose !== purpose)

export const itemsByStage = (items: Item[]) =>
  Object.keys(STAGES)
    .map(stage => ({ stage, items: items.filter(i => i.stage === stage) }))
    .filter(s => s.items.length > 0)
export const itemFields = (item: Item): FieldSpec[] => [
  {
    key: 'status',
    label: 'STATUS',
    kind: 'choice',
    required: true,
    options: [
      { value: 'OPEN', label: 'Open' },
      { value: 'DONE', label: 'Done' },
      ...(item.only_when ? [{ value: 'NOT_NEEDED', label: 'Not needed' }] : []),
    ],
  },
  { key: 'reference', label: 'NUMBER OR NAME', required: item.kind === 'DOC', when: v => v.status !== 'NOT_NEEDED' },
  { key: 'valid_until', label: 'VALID UNTIL', kind: 'day', when: v => item.kind === 'DOC' && v.status === 'DONE' },
  { key: 'note', label: 'NOTE OR REASON', max: 1000 },
]
export const itemOf = (i: Item): Values => ({
  ...{ id: String(i.id), step: i.step, status: i.status === 'OPEN' ? 'DONE' : i.status },
  ...{ reference: i.reference ?? '', valid_until: i.valid_until ?? '', note: i.note ?? '' },
})

const NEXT_FACTS: Partial<Record<State, string[]>> = {
  READY: ['SUBMITTED'],
  SUBMITTED: ['REGISTERED', 'HOLD', 'CANCELLED'],
  REGISTERED: ['HOLD', 'INSPECTED', 'ASSESSED', 'RELEASED', 'CANCELLED'],
  RELEASED: ['LEFT', 'HOLD', 'CANCELLED'],
  LEFT: ['LEFT'],
}
/** What can have happened next: only what the order of things allows */
export function factOptions({ state, facts }: Pick<CustomsFile, 'state' | 'facts'>): Opt[] {
  const next = NEXT_FACTS[state] ?? []
  const held = facts.holds > 0 && next.length > 0
  const kinds = held ? ['HOLD_OVER', ...next.filter(k => k !== 'RELEASED' && k !== 'LEFT')] : next
  return kinds.map(value => ({ value, label: eventName(value) }))
}
/** The line of the file that a report of the broker can become; the other reports are only read */
const REPORTED: Record<string, string> = { FILED: 'SUBMITTED', INSPECTED: 'INSPECTED', RELEASED: 'RELEASED' }
/** Whether a report is written down in the file, and the form a person checks to write it down when its turn has come */
export function reportOf(r: Report, file: Pick<CustomsFile, 'state' | 'facts' | 'events'>) {
  const kind = REPORTED[r.code]
  const written = file.events.some(e => e.kind === kind && !e.back)
  const due = !written && factOptions(file).some(o => o.value === kind)
  const form: Values = { kind, happened_on: r.on, reference: r.reference ?? '', packages: '', note: '' }
  return { counts: !!kind, written, form: due ? form : null }
}
const counts = (v: Values) => v.kind === 'RELEASED' || v.kind === 'LEFT'
export const factFields = (file: CustomsFile): FieldSpec[] => [
  { key: 'kind', label: 'WHAT HAPPENED', kind: 'choice', required: true, options: factOptions(file) },
  { key: 'happened_on', label: 'DAY', kind: 'day', required: true },
  { key: 'reference', label: 'NUMBER OR PAPER THAT PROVES IT', required: true },
  { key: 'packages', label: 'PACKAGES', kind: 'number', when: counts },
  { key: 'note', label: 'NOTE', max: 1000 },
]
/** Packages that customs released and that did not leave; null while one of the two is unknown */
export const notGone = ({ facts: f }: CustomsFile) =>
  f.released_packages === null || !f.left_customs ? null : f.released_packages - (f.left_packages ?? 0)

/** The words of a code; a code without words shows itself */
export const say = (words: Record<string, string>, code: string | null) => (code ? (words[code] ?? code) : '—')
const ALL_WORDS = { ...PLACES, ...USES, ...PURPOSES, ...ROUTES }
/** The words of the codes the history keeps: 'IM01 / IP02', 'OVERSEAS > MAINLAND > PROCESS' */
export const codeWords = (codes: string | null) => (codes ?? '').split(/ [/>] /).map(c => say(ALL_WORDS, c || null))
export const isLate = (f: Pick<Listed, 'state' | 'due_on'>, today: string) =>
  f.state !== 'CLOSED' && !!f.due_on && f.due_on < today

/** Where each module works; the file leads there */
export const MODULE_PAGES: Record<string, string> = {
  LCM: '/customs/landed-cost',
  EDF: '/customs/claims',
  QIZ: '/customs/origin',
  COO: '/customs/origin',
  DRW: '/customs/claims',
  TAD: '/customs/custody',
  FZN: '/customs/zones',
  EZN: '/customs/economic-zones',
  BWH: '/customs/warehouses',
  TRN: '/customs/transit',
  EXF: '/customs/exports',
  EXT: '/customs/temporary-exports',
  REX: '/customs/re-exports',
  RIM: '/customs/re-imports',
  TMP: '/customs/claims',
  ICA: '/customs/ica',
  IDA: '/customs/ida',
  FNL: '/customs/claims',
}

const GROUPS = { TODO: ['QUESTION', 'REVIEW', 'PREPARE', 'READY'], CUSTOMS: ['SUBMITTED', 'REGISTERED', 'RELEASED'] }
/** The numbers above the list */
export const summary = (files: Listed[], today: string) => ({
  open: files.filter(f => f.state !== 'CLOSED').length,
  before: files.filter(f => GROUPS.TODO.includes(f.state)).length,
  atCustoms: files.filter(f => GROUPS.CUSTOMS.includes(f.state)).length,
  held: files.filter(f => f.holds > 0).length,
  late: files.filter(f => isLate(f, today)).length,
})

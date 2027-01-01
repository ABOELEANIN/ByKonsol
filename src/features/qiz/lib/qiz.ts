// Factories in qualified zones, their periods and rules as the database gives them, with the words of their codes.
type Opt = { value: string; label: string }

export type Facility = {
  id: string
  name: string
  zone: string | null
  qualification_no: string | null
  valid_from: string | null
  valid_to: string | null
  suspended_on: string | null
  note: string | null
  state: string
}
export type Rule = {
  id: string
  rule_code: string
  counts: string[]
  min_pct: number
  source_id: string
  source: string
  url: string | null
  verified_on: string | null
  effective_from: string
  effective_to: string | null
  method: string
  note: string | null
}
/** A product that may go to the United States under the zones */
export type Product = {
  id: string
  item_code: string
  basis: string
  valid_from: string
  valid_to: string | null
  note: string | null
}
/** Where a factory is approved to produce */
export type Address = {
  id: string
  facility_id: string
  address: string
  approval_ref: string
  approved_on: string
  ended_on: string | null
  note: string | null
}
/** What stands in the way in an open period; without document_ref it is about the whole period */
export type Exception = {
  kind: string
  period_id: string
  facility: string
  first_day: string
  last_day: string
  document_ref: string | null
  day: string | null
}
export type Invoice = {
  step: number
  seller: string
  buyer: string
  invoice_no: string
  day: string
  amount: number
  currency: string
}
export type RuleResult = {
  rule_code: string
  counts: string[]
  min_pct: number
  counted: number
  open: number
  /** What the share is taken of: the exports or the cost of production; empty while the cost is missing */
  base: number | null
  needed: number | null
  difference: number | null
  share: number | null
  state: string
}
export type Result = {
  exports: number
  exports_outside: number
  inputs_unproven: number
  rules: RuleResult[]
  state: string
}
export type Period = {
  id: string
  facility_id: string
  facility: string
  first_day: string
  last_day: string
  currency: string
  method: 'EXPORT_VALUE' | 'PRODUCTION_COST'
  production_cost: number | null
  production_cost_ref: string | null
  status: 'OPEN' | 'CLOSED'
  note: string | null
  days_left: number
  result: Result
}
export type Export = {
  id: string
  declaration_no: string | null
  item_code: string | null
  day: string | null
  amount: number
  currency: string | null
}
export type Entry = {
  id: string
  kind: 'EXPORT' | 'INPUT'
  content: string | null
  day: string
  partner: string
  document_ref: string
  description: string | null
  amount: number
  currency: string
  fx_rate: number
  evidence_ref: string | null
  evidence_until: string | null
  declaration_line_id: string | null
  intermediary: string | null
  importer: string | null
  consignee: string | null
  broker: string | null
  sale_ref: string | null
  transport_ref: string | null
  direct_shipment: boolean | null
  item_code: string | null
  address_id: string | null
  maker_ref: string | null
  maker_on: string | null
  /** The invoices from the factory to the importer, for an export */
  invoices: Invoice[] | null
  value: number
  state: string
  missing: string[] | null
  /** The five questions of an export, each with its newest answer; none for content */
  checks: Check[] | null
  route: { declaration_no: string | null; pof: string | null; pol: string | null; pod: string | null } | null
}
export type Check = { topic: string; answer: string; basis: string; answered_on: string; by: string | null }
/** Each question is answered by itself: goods can be originating and still not qualify, or be sold at a wrong value */
export const TOPICS = [
  { value: 'ORIGIN', label: 'Is the origin proven?' },
  { value: 'QUALIFICATION', label: 'Do the goods qualify under the zone rules?' },
  { value: 'VALUATION', label: 'Is the customs value right?' },
  { value: 'SALE', label: 'Is the sale to the United States proven?' },
  { value: 'DOCUMENTS', label: 'Do the documents fit together?' },
]
export const ANSWERS = [
  { value: 'YES', label: 'Yes' },
  { value: 'NO', label: 'No' },
  { value: 'OPEN', label: 'Not clear yet' },
]
export const answerTo = (e: Pick<Entry, 'checks'>, topic: string) => e.checks?.find(c => c.topic === topic)
/** How many of the five are answered with yes */
export const answered = (e: Pick<Entry, 'checks'>) => (e.checks ?? []).filter(c => c.answer === 'YES').length
export type Home = {
  on: boolean
  is_admin: boolean
  facilities: Facility[]
  rules: Rule[]
  sources: { id: string; name: string }[]
  products: Product[]
  addresses: Address[]
  exceptions: Exception[]
  periods: Period[]
  exports: Export[]
}

export const CONTENTS: Opt[] = [
  { value: 'ISRAEL', label: 'Israeli content' },
  { value: 'EGYPT', label: 'Egyptian content' },
  { value: 'US', label: 'Content from the United States' },
  { value: 'PROCESSING', label: 'Processing in the zone' },
  { value: 'OTHER', label: 'Other content, does not count' },
]
export const STATES: Opt[] = [
  { value: 'MET', label: 'Met' },
  { value: 'CONDITIONAL', label: 'Met, rule not confirmed' },
  { value: 'NOT_MET', label: 'Not met' },
  { value: 'EVIDENCE_MISSING', label: 'Evidence is missing' },
  { value: 'FACILITY', label: 'Factory not qualified' },
  { value: 'COST_MISSING', label: 'Cost of production is missing' },
  { value: 'NOT_ASSESSED', label: 'Not judged yet' },
]
export const FACILITY_STATES: Opt[] = [
  { value: 'QUALIFIED', label: 'Qualified' },
  { value: 'EXPIRED', label: 'Ended' },
  { value: 'NOT_YET', label: 'Not valid yet' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'NO_EVIDENCE', label: 'No evidence' },
]
export const ENTRY_STATES: Opt[] = [
  ...FACILITY_STATES,
  { value: 'COUNTS', label: 'Counts' },
  { value: 'DOES_NOT_COUNT', label: 'Does not count' },
]
const MISSING: Opt[] = [
  { value: 'TRANSPORT', label: 'Transport document' },
  { value: 'DIRECT', label: 'Direct shipment' },
  { value: 'SALE', label: 'Evidence of the sale' },
  { value: 'IMPORTER', label: 'Importer' },
  { value: 'MAKER', label: 'Declaration of the manufacturer' },
  { value: 'PRODUCT', label: 'Product in the list of eligible products' },
  { value: 'ADDRESS', label: 'Approved production address' },
  { value: 'CHAIN', label: 'Invoices that follow one another' },
  { value: 'QUESTIONS', label: 'Answers to the five questions' },
]
/** The reasons of the list of exceptions: what an export lacks, and what is wrong with a period, a factory or a purchase */
const EXCEPTIONS: Opt[] = [
  ...MISSING,
  { value: 'PERIOD_NOT_MET', label: 'The shares of the period are not met' },
  { value: 'PERIOD_COST_MISSING', label: 'Cost of production is missing' },
  { value: 'FACILITY', label: 'Factory not qualified on this day' },
  { value: 'NO_EVIDENCE', label: 'Evidence of the content' },
  { value: 'EXPIRED', label: 'Evidence had ended before this day' },
]
export const exceptionName = (kind: string) => labelIn(EXCEPTIONS, kind)
/** The exceptions of one document or of one period together, in the order of the database */
export function byDocument(list: Exception[]) {
  const rows = new Map<string, { first: Exception; kinds: string[] }>()
  for (const x of list) {
    const key = [x.period_id, x.document_ref, x.day].join('|')
    const row = rows.get(key)
    if (row) row.kinds.push(x.kind)
    else rows.set(key, { first: x, kinds: [x.kind] })
  }
  return [...rows].map(([key, row]) => ({ key, ...row }))
}
export const exceptionFile = (list: Exception[]) =>
  list.map(x => ({
    ...{ FACTORY: x.facility, 'FIRST DAY': x.first_day, 'LAST DAY': x.last_day, INVOICE: x.document_ref, DAY: x.day },
    'WHAT IS MISSING': exceptionName(x.kind),
  }))
/** How a period is worked out */
export const METHODS: Opt[] = [
  { value: 'EXPORT_VALUE', label: 'By the value of the exports' },
  { value: 'PRODUCTION_COST', label: 'By the cost of production' },
]
/** What the share of a rule is taken of, and for which periods it holds */
export const RULE_METHODS: Opt[] = [
  { value: 'ALL', label: 'The value of the exports, in every period' },
  { value: 'EXPORT_VALUE', label: 'The value of the exports, only in periods worked out by it' },
  { value: 'PRODUCTION_COST', label: 'The cost of production, only in periods worked out by it' },
]
export const labelIn = (list: Opt[], value: string | null) => list.find(o => o.value === value)?.label ?? value ?? ''
export const missingWords = (e: Entry) => (e.missing ?? []).map(m => labelIn(MISSING, m))
/** ISRAELI_CONTENT is shown as ISRAELI CONTENT */
export const ruleName = (code: string) => code.replaceAll('_', ' ')

const GOOD = ['MET', 'QUALIFIED', 'COUNTS']
const BAD = ['NOT_MET', 'FACILITY', 'COST_MISSING', 'EXPIRED', 'SUSPENDED']
export const tone = (state: string): 'good' | 'bad' | 'open' =>
  GOOD.includes(state) ? 'good' : BAD.includes(state) ? 'bad' : 'open'

/** An open period that would fail as it stands: there is still time to buy or to get evidence */
export const atRisk = (p: Period) =>
  p.status === 'OPEN' && ['NOT_MET', 'EVIDENCE_MISSING', 'FACILITY', 'COST_MISSING'].includes(p.result.state)

/** The boxes of a form: what the record has as text, or empty */
const boxes = <K extends string>(keys: readonly K[], from?: Partial<Record<K, unknown>>) =>
  Object.fromEntries(keys.map(k => [k, String(from?.[k] ?? '')])) as Record<K, string>

const FACILITY = [
  ...(['id', 'name', 'zone', 'qualification_no', 'valid_from', 'valid_to', 'suspended_on', 'note'] as const),
]
export type FacilityForm = Record<(typeof FACILITY)[number], string>
export const facilityForm = (f?: Facility): FacilityForm => boxes(FACILITY, f)

const RULE = ['id', 'rule_code', 'min_pct', 'source_id', 'effective_from', 'effective_to', 'method', 'note'] as const
export type RuleForm = Record<(typeof RULE)[number], string> & { counts: string[] }
export const ruleForm = (r?: Rule): RuleForm => ({
  ...boxes(RULE, { method: 'ALL', ...r }),
  counts: r?.counts ?? [],
})

const PRODUCT = ['id', 'item_code', 'basis', 'valid_from', 'valid_to', 'note'] as const
export type ProductForm = Record<(typeof PRODUCT)[number], string>
export const productForm = (p?: Product): ProductForm => boxes(PRODUCT, p)

const ADDRESS = ['id', 'facility_id', 'address', 'approval_ref', 'approved_on', 'ended_on', 'note'] as const
export type AddressForm = Record<(typeof ADDRESS)[number], string>
export const addressForm = (facility: string, a?: Address): AddressForm =>
  boxes(ADDRESS, a ?? { facility_id: facility })

const INVOICE = ['seller', 'buyer', 'invoice_no', 'day', 'amount', 'currency'] as const
export type InvoiceForm = Record<(typeof INVOICE)[number], string>
export type ChainForm = { entry_id: string; title: string; importer: string; invoices: InvoiceForm[] }
export const chainForm = (e: Entry): ChainForm => ({
  ...{ entry_id: e.id, title: e.document_ref, importer: e.importer ?? '' },
  invoices: (e.invoices ?? []).map(i => boxes(INVOICE, i)),
})
/** The next invoice is sold by whoever bought last, in the same currency */
export const withInvoice = (f: ChainForm): ChainForm => {
  const last = f.invoices.at(-1)
  return { ...f, invoices: [...f.invoices, boxes(INVOICE, { seller: last?.buyer, currency: last?.currency ?? 'USD' })] }
}
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
/** Where the chain breaks: the numbers of the invoices whose seller did not buy the goods before */
export const breaksAt = (f: ChainForm) =>
  f.invoices.flatMap((x, i) => (i > 0 && !same(x.seller, f.invoices[i - 1]!.buyer) ? [i + 1] : []))

const PERIOD = [
  ...(['id', 'facility_id', 'first_day', 'last_day', 'currency', 'note'] as const),
  ...(['method', 'production_cost', 'production_cost_ref'] as const),
]
export type PeriodForm = Record<(typeof PERIOD)[number], string>
/** An open period as its window shows it */
export const periodAgain = (p: Period): PeriodForm => boxes(PERIOD, p)
/** The protocol counts per calendar quarter: the last day of the quarter in which this day lies */
export function quarterEnd(day: string): string {
  const d = new Date(`${day}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return ''
  return new Date(Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3 + 3, 0)).toISOString().slice(0, 10)
}

/** A new period begins the day after the last one of the factory and ends with its quarter */
export function periodForm(home: Home, facility = home.facilities[0]?.id ?? ''): PeriodForm {
  const before = home.periods
    .filter(p => p.facility_id === facility)
    .sort((a, b) => b.last_day.localeCompare(a.last_day))[0]
  const empty = { ...boxes(PERIOD), facility_id: facility, method: before?.method ?? 'EXPORT_VALUE' }
  if (!before) return { ...empty, first_day: '', currency: 'USD' }
  const next = new Date(Date.parse(`${before.last_day}T00:00:00Z`) + 86_400_000)
  const first_day = next.toISOString().slice(0, 10)
  return { ...empty, first_day, last_day: quarterEnd(first_day), currency: before.currency }
}

const ENTRY = [
  ...(['id', 'content', 'day', 'partner', 'document_ref', 'description', 'currency', 'evidence_ref'] as const),
  ...(['evidence_until', 'declaration_line_id', 'intermediary', 'importer', 'sale_ref', 'transport_ref'] as const),
  ...(['consignee', 'broker', 'item_code', 'address_id', 'maker_ref', 'maker_on'] as const),
  ...(['amount', 'fx_rate', 'direct_shipment'] as const),
]
export type EntryForm = Record<(typeof ENTRY)[number], string> & { period_id: string; kind: Entry['kind'] }
export const entryForm = (p: Period, kind: Entry['kind'], e?: Entry): EntryForm => ({
  ...boxes(ENTRY, e ?? { currency: p.currency }),
  period_id: p.id,
  kind,
})
/** Choosing a released export fills in what its declaration says */
export function withExport(f: EntryForm, x: Export | undefined): EntryForm {
  if (!x) return { ...f, declaration_line_id: '' }
  const said = Object.entries({
    ...{ day: x.day, currency: x.currency, description: x.item_code, item_code: x.item_code },
  }).filter(([, v]) => v)
  return { ...f, ...Object.fromEntries(said), declaration_line_id: x.id, amount: String(x.amount) }
}

/** The statement of a period: first each rule, then every entry it was worked out from */
export function statement(p: Period, entries: Entry[]): Record<string, unknown>[] {
  const head = { factory: p.facility, first_day: p.first_day, last_day: p.last_day, currency: p.currency }
  return [
    ...p.result.rules.map(r => ({
      ...head,
      ...{ line: 'RULE', name: r.rule_code, state: r.state, required_pct: r.min_pct, share_pct: r.share },
      ...{ value: r.counted, needed: r.needed, difference: r.difference },
    })),
    ...entries.map(e => ({
      ...head,
      ...{ line: e.kind, name: e.content ?? '', state: e.state, day: e.day, partner: e.partner },
      ...{ document: e.document_ref, evidence: e.evidence_ref, evidence_until: e.evidence_until },
      ...{ amount: e.amount, amount_currency: e.currency, rate: e.fx_rate, value: e.value },
    })),
  ]
}

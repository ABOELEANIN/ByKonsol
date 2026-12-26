// The fields of the windows of the page CUSTOMS SETTLEMENTS, and what a new one starts with.
import type { FieldSpec, Values } from '@/features/customs/fields'
import { ANY_REGIME, REGIMES } from '@/features/obligations/parts'
import { todayIso } from '@/shared/lib/format'
import { ANSWERS, PART_MONTH, STARTS, type Found, type Home, type ImportLine, type Settlement } from './settlements'
import { openOf, sumOf } from './steps'

const text = (n: number | null | undefined) => (n ? String(n) : '')
export const newSettlement = (): Values => ({ line_id: '', required_on: todayIso(), counts_until: '' })
/** What a yearly report found, ready to be checked and numbered by a person. The database works its amounts out. */
export const fromReport = (f: Found, cause: string): Values => ({
  ...newSettlement(),
  ...{ line_id: f.line_id ?? '', report_id: f.report_id, product: f.product, uom: f.uom ?? '' },
  ...{ qty: text(f.left_qty), cause },
})
export const newAnswer = (f: Found): Values => ({ exposure_id: f.id, kind: 'WAIVED', qty: text(f.left_qty) })
export const answerFields: FieldSpec[] = [
  { key: 'kind', label: 'ANSWER', kind: 'choice', required: true, options: ANSWERS },
  { key: 'qty', label: 'QUANTITY', kind: 'number', required: true },
  { key: 'reference', label: 'NUMBER OF THE PAPER', required: true, max: 200 },
  { key: 'reason', label: 'REASON', required: true, max: 2000 },
]
export const editSettlement = (s: Settlement): Values => ({
  ...{ id: s.id, line_id: s.line_id, settlement_no: s.settlement_no, cause: s.cause, qty: text(s.qty) },
  ...(s.from_report
    ? { report_id: s.report_id ?? '', product: s.product ?? '', uom: s.uom ?? '' }
    : { principal: text(s.principal), vat_on_duty: text(s.vat_on_duty), other_duty: text(s.other_duty) }),
  ...{
    found_on: s.found_on ?? '',
    required_on: s.required_on,
    due_on: s.due_on ?? '',
    counts_until: s.counts_until ?? '',
  },
})
/** The amounts of a settlement of a yearly report come from its differences */
const typed = (v: Values) => !v.report_id
const lineName = (l: ImportLine) =>
  `${l.declaration_no ?? '—'} / ${l.line_no} · ${l.description ?? ''} · ${l.registered_on}`
export const settlementFields = (lines: ImportLine[], fixed: boolean): FieldSpec[] => [
  { key: 'settlement_no', label: 'NUMBER OF THIS SETTLEMENT', required: true, max: 60 },
  {
    ...{ key: 'line_id', label: 'LINE OF THE IMPORT DECLARATION', kind: 'choice', required: true },
    ...{ none: 'Choose the declaration', when: () => !fixed },
    options: lines.map(l => ({ value: l.line_id, label: lineName(l) })),
  },
  { key: 'cause', label: 'WHY IT HAS TO BE SETTLED', required: true, max: 1000 },
  { key: 'qty', label: 'QUANTITY TO SETTLE', kind: 'number' },
  { key: 'principal', label: 'DUTY THAT IS DUE', kind: 'number', when: typed },
  { key: 'vat_on_duty', label: 'VAT ON THE DUTY', kind: 'number', when: typed },
  { key: 'other_duty', label: 'OTHER DUTY', kind: 'number', when: typed },
  { key: 'found_on', label: 'FOUND ON', kind: 'day' },
  { key: 'required_on', label: 'HAS TO BE SETTLED SINCE', kind: 'day', required: true },
  { key: 'due_on', label: 'LAST DAY TO PAY', kind: 'day' },
  { key: 'counts_until', label: 'COUNT THE CHARGE UNTIL', kind: 'day' },
]

export const newRule = (): Values => ({
  ...{ regime: 'ANY', month_pct: '', part_month: 'FULL', starts_at: 'REGISTERED', vat_pct: '', valid_from: todayIso() },
})
export const ruleFields = (sources: Home['sources']): FieldSpec[] => [
  { key: 'regime', label: 'REGIME', kind: 'choice', required: true, options: [ANY_REGIME, ...REGIMES] },
  { key: 'month_pct', label: 'RATE FOR A MONTH %', kind: 'number', required: true },
  { key: 'part_month', label: 'PART OF A MONTH', kind: 'choice', required: true, options: PART_MONTH },
  { key: 'starts_at', label: 'COUNTS FROM', kind: 'choice', required: true, options: STARTS },
  { key: 'vat_pct', label: 'VAT ON THE CHARGE %', kind: 'number', hint: 'Empty: the VAT rate of the declaration' },
  { key: 'valid_from', label: 'FROM', kind: 'day', required: true },
  {
    ...{ key: 'source_id', label: 'CONFIRMED OFFICIAL SOURCE', kind: 'choice', none: 'None yet' },
    options: sources.map(s => ({ value: String(s.id), label: s.name })),
  },
  { key: 'basis', label: 'WHAT IT STANDS ON', required: true, max: 1000, hint: 'Law, letter or decision of Finance' },
]

/** The steps that need a paper or amounts; the others are one press */
export type Asked = 'SUBMIT' | 'ASSESS' | 'CLOSE' | 'PAY'
export const TITLES: Record<Asked, string> = {
  SUBMIT: 'SEND TO CUSTOMS',
  ASSESS: 'ASSESSMENT OF CUSTOMS',
  CLOSE: 'CLOSED BY CUSTOMS',
  PAY: 'WRITE A PAYMENT DOWN',
}
export function newStep(s: Settlement, action: Asked): Values {
  const base = { id: s.id, action, [action === 'PAY' ? 'paid_on' : 'day']: todayIso() }
  if (action === 'SUBMIT' || action === 'CLOSE') return base
  const amount = (code: Parameters<typeof sumOf>[1]) =>
    String((action === 'PAY' ? openOf(sumOf(s, code)) : sumOf(s, code)?.amount) ?? '')
  return {
    ...base,
    ...{ duty: amount('DUTY_PRINCIPAL_DUE'), charge: amount('ADDITIONAL_CUSTOMS_CHARGE') },
    ...{ vat: amount('VAT_ON_ADDITIONAL_CUSTOMS_CHARGE'), other_duty: amount('OTHER_DUTY_ADJUSTMENT') },
    other_vat: amount('OTHER_VAT_ADJUSTMENT'),
  }
}
const five = (required: boolean): FieldSpec[] => [
  { key: 'duty', label: 'DUTY THAT IS DUE', kind: 'number', required },
  { key: 'charge', label: 'ADDITIONAL MONTHLY CHARGE', kind: 'number', required },
  { key: 'vat', label: 'VAT ON THE MONTHLY CHARGE', kind: 'number', required },
  { key: 'other_duty', label: 'OTHER DUTY', kind: 'number' },
  { key: 'other_vat', label: 'VAT ON THE DUTY', kind: 'number' },
]
const NOTE: FieldSpec = { key: 'note', label: 'NOTE', max: 2000 }
export function stepFields(action: string): FieldSpec[] {
  if (action === 'PAY')
    return [
      { key: 'receipt', label: 'NUMBER OF THE RECEIPT', required: true, max: 100 },
      { key: 'paid_on', label: 'PAID ON', kind: 'day', required: true },
      ...five(false),
    ]
  const paper: FieldSpec[] = [
    { key: 'reference', label: 'NUMBER OF THE PAPER', required: true, max: 100 },
    { key: 'day', label: 'DAY', kind: 'day', required: true },
  ]
  return action === 'ASSESS' ? [...paper, ...five(true), NOTE] : [...paper, NOTE]
}

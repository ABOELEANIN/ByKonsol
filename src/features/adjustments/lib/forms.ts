// The windows of the page LANDED COST ADJUSTMENTS: their fields, and what a new one starts with.
import type { FieldSpec, Values } from '@/features/customs/fields'
import { todayIso } from '@/shared/lib/format'
import {
  CAUSES,
  QUANTITIES,
  type Adjustment,
  type Home,
  type ImportLine,
  type LotNow,
  type Waiting,
} from './adjustments'

const CAUSE_OF: Record<string, string> = {
  ...{ TEMP_ADMISSION: 'TAD_SETTLEMENT', FREE_ZONE: 'FZN_SETTLEMENT', ECONOMIC_ZONE: 'EZN_SETTLEMENT' },
}
export const newAdjustment = (): Values => ({ line_id: '', booked_on: todayIso(), cause: '' })
export const newRate = (books: string): Values => ({
  ...{ from_currency: '', to_currency: books, rate: '', rate_on: todayIso(), source: '' },
})
export const rateFields: FieldSpec[] = [
  { key: 'from_currency', label: 'ONE UNIT OF', required: true, max: 3, hint: 'USD' },
  { key: 'rate', label: 'IS THIS MUCH', kind: 'number', required: true },
  { key: 'to_currency', label: 'OF THIS CURRENCY', required: true, max: 3, hint: 'EGP' },
  { key: 'rate_on', label: 'DAY OF THE RATE', kind: 'day', required: true },
  { key: 'source', label: 'WHERE THE RATE COMES FROM', required: true, max: 300, hint: 'Bank and kind of rate' },
]
export const fromSettlement = (w: Waiting): Values => ({
  ...newAdjustment(),
  ...{ line_id: w.line_id, settlement_id: w.settlement_id, adjustment_no: `LC-${w.settlement_no}`, reason: w.cause },
  ...{ reference: w.assessment_no ?? w.settlement_no, cause: CAUSE_OF[w.regime] ?? 'REASSESSMENT' },
})
const amount = (a: Adjustment, code: string) => String(a.parts.find(p => p.code === code)?.source_amount ?? '')
/** The key of a quantity that a person typed for one lot */
export const lotKey = (l: { item_code: string; lot_no: string }, key: string) => `${l.item_code}/${l.lot_no}/${key}`
export const editAdjustment = (a: Adjustment): Values => ({
  ...{ id: a.id, line_id: a.line_id, settlement_id: a.settlement_id ?? '', adjustment_no: a.adjustment_no },
  ...{ cause: a.cause, booked_on: a.booked_on, reference: a.reference, reason: a.reason },
  ...{ finance_person: a.finance_person ?? '', answer_by: a.answer_by ?? '' },
  ...{ duty: amount(a, 'DUTY_PRINCIPAL_DUE'), charge: amount(a, 'ADDITIONAL_CUSTOMS_CHARGE') },
  ...{ vat: amount(a, 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE'), other_duty: amount(a, 'OTHER_DUTY_ADJUSTMENT') },
  other_vat: amount(a, 'OTHER_VAT_ADJUSTMENT'),
  ...Object.fromEntries(
    a.lots
      .filter(l => l.by_hand_why)
      .flatMap(l => [
        ...QUANTITIES.map(q => [lotKey(l, q.key), String(l[q.key])]),
        [lotKey(l, 'by_hand_why'), l.by_hand_why ?? ''],
      ]),
  ),
})

const own = (v: Values) => !v.settlement_id
export const adjustmentFields = (home: Home): FieldSpec[] => [
  { key: 'adjustment_no', label: 'NUMBER OF THIS ADJUSTMENT', required: true, max: 60 },
  {
    ...{ key: 'line_id', label: 'LINE OF THE IMPORT DECLARATION', kind: 'choice', required: true },
    ...{ none: 'Choose the declaration', when: v => own(v) && !v.id },
    options: home.lines.map(l => ({
      value: l.line_id,
      label: [`${l.declaration_no ?? '—'} / ${l.line_no}`, l.description, l.registered_on].filter(Boolean).join(' · '),
    })),
  },
  { key: 'cause', label: 'CAUSE', kind: 'choice', required: true, none: 'Choose', options: CAUSES },
  { key: 'reason', label: 'REASON', required: true, max: 1000 },
  { key: 'reference', label: 'NUMBER OF THE PAPER', required: true, max: 200 },
  { key: 'booked_on', label: 'DAY IN THE BOOKS', kind: 'day', required: true },
  { key: 'duty', label: 'DUTY', kind: 'number', when: own, hint: 'Below 0 when it is given back' },
  { key: 'charge', label: 'ADDITIONAL MONTHLY CHARGE', kind: 'number', when: own },
  { key: 'vat', label: 'VAT ON THE MONTHLY CHARGE', kind: 'number', when: own },
  { key: 'other_duty', label: 'OTHER DUTY', kind: 'number', when: own },
  { key: 'other_vat', label: 'VAT ON THE DUTY', kind: 'number', when: own },
  {
    ...{ key: 'finance_person', label: 'PERSON OF FINANCE', kind: 'choice', none: 'Nobody in particular' },
    options: home.people.map(p => ({ value: p.id, label: p.name ?? '—' })),
  },
  { key: 'answer_by', label: 'FINANCE ANSWERS UNTIL', kind: 'day' },
]
export const lotFields = (l: LotNow): FieldSpec[] => [
  ...QUANTITIES.map(q => ({ key: lotKey(l, q.key), label: q.label, kind: 'number' as const, hint: String(l[q.key]) })),
  { key: lotKey(l, 'by_hand_why'), label: 'WHY IT IS DIVIDED BY HAND', max: 1000 },
]

const number = (text: string | undefined) => (text?.trim() ? Number(text) : 0)
/** What is sent: only the lots that a person divided by hand are named */
export function toSave(v: Values, line: ImportLine | undefined) {
  const typed = (l: LotNow) => [...QUANTITIES.map(q => q.key), 'by_hand_why'].some(k => v[lotKey(l, k)]?.trim())
  const plain = Object.fromEntries(Object.entries(v).filter(([k]) => !k.includes('/')))
  return {
    ...plain,
    places: (line?.lots ?? []).filter(typed).map(l => ({
      ...{ item_code: l.item_code, lot_no: l.lot_no, by_hand_why: v[lotKey(l, 'by_hand_why')] ?? '' },
      ...Object.fromEntries(QUANTITIES.map(q => [q.key, number(v[lotKey(l, q.key)])])),
    })),
  }
}

/** The steps that are written down with their evidence */
export const STEP_TITLES: Record<string, string> = {
  ...{ NOTIFIED: 'FINANCE INFORMED', ACKNOWLEDGED: 'CONFIRMED BY FINANCE', TREATED: 'TREATMENT APPROVED BY FINANCE' },
  ...{ POSTED: 'WRITTEN IN THE BOOKS', RECONCILED: 'CHECKED AGAINST THE BOOKS', CLOSED: 'CLOSE' },
}
export const newStep = (a: Adjustment, action: string): Values => ({ id: a.id, action, day: todayIso() })
export function stepFields(action: string): FieldSpec[] {
  const books = action === 'POSTED'
  return [
    {
      ...{ key: 'reference', max: 200, required: books },
      label: books ? 'NUMBER OF THE ENTRY IN THE BOOKS' : 'NUMBER OF THE LETTER OR MESSAGE',
      hint: books ? undefined : 'The person of Finance can leave it empty',
      // the entry is checked with the number that was written down before
      when: () => action !== 'CLOSED' && action !== 'RECONCILED',
    },
    { key: 'day', label: 'DAY', kind: 'day', required: true },
    { key: 'note', label: 'NOTE', max: 2000 },
  ]
}

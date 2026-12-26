// What Finance books beside the landed cost: exchange differences under a rule, and every amount beside the file of the accounting program.
import type { FieldSpec, Values } from '@/features/customs/fields'
import { todayIso } from '@/shared/lib/format'

type S = string | null
type N = number | null
type Opt = { value: string; label: string }

export const RULE_STATES: Opt[] = [
  { value: 'PROPOSED', label: 'Waits for approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REFUSED', label: 'Refused' },
  { value: 'TAKEN_BACK', label: 'Taken back' },
]
export const DAYS: Opt[] = [
  { value: 'SAME_DAY', label: 'The day of the payment or correction' },
  { value: 'MONTH_END', label: 'The last day of its month' },
]
export const CAUSES: Opt[] = [
  { value: 'PAYMENT', label: 'Paid at another rate' },
  { value: 'CORRECTION', label: 'Written again at another rate' },
]
export const ENTRY_STATES: Opt[] = [
  { value: 'PREPARED', label: 'Waits for approval' },
  { value: 'APPROVED', label: 'Approved, not in the books yet' },
  { value: 'POSTED', label: 'Written in the books' },
  { value: 'RECONCILED', label: 'Checked against the books' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
]
export const MISFITS: Record<string, string> = {
  NO_ENTRY: 'No file of the accounting program shows this entry',
  CURRENCY: 'The entry is in another currency',
  PERIOD: 'The entry is in another month',
  ACCOUNT: 'The accounts or the amount are different',
}
export const PART_STATES: Opt[] = [
  { value: 'FITS', label: 'Fits' },
  { value: 'DIFFERENT', label: 'Different in the books' },
  { value: 'NO_ENTRY', label: 'No file shows the entry' },
  { value: 'NO_ACCOUNT', label: 'Finance has not set the account' },
  { value: 'NOT_POSTED', label: 'Confirmed by Finance, not in the books yet' },
  { value: 'NOT_ANSWERED', label: 'Finance has not confirmed it' },
  { value: 'NOT_BOOKED', label: 'For information, not booked' },
]
export const nameIn = (list: Opt[], value: string) => list.find(o => o.value === value)?.label ?? value

export type Rule = {
  id: string
  valid_from: string
  loss_account: string
  gain_account: string
  other_account: string
  booked_when: string
  smallest: number
  basis: string
  status: 'PROPOSED' | 'APPROVED' | 'REFUSED' | 'TAKEN_BACK'
  decided_why: S
  by: S
  decider: S
}
export type Difference = {
  settlement_id: string
  settlement_no: string
  source: string
  kind: string
  happened_on: string
  reference: string
  source_amount: number
  source_currency: string
  rate_books: number
  /** Unknown: there is no approved rate for that day */
  rate_then: N
  amount: N
  currency: string
  rule: boolean
  /** The rule books nothing this small */
  small: boolean | null
  /** The amount of the entry it has already */
  booked: N
}
export type Entry = Omit<Difference, 'rule' | 'small' | 'booked' | 'amount'> & {
  id: string
  amount: number
  debit_account: string
  credit_account: string
  booked_on: string
  status: 'PREPARED' | 'APPROVED' | 'POSTED' | 'RECONCILED' | 'WITHDRAWN'
  entry_no: S
  reverses_id: S
  taken_back: boolean
  note: S
  by: S
  decider: S
  misfit: S
  /** The difference is another one now than the entry says */
  changed: boolean
}
export type Part = {
  adjustment_id: string
  adjustment_no: string
  declaration_no: S
  line_no: number
  code: string
  source_amount: number
  source_currency: string
  amount: number
  currency: string
  account: S
  answered_on: S
  entry_no: S
  in_books: N
  needed: N
  state: string
}
export type Home = { rules: Rule[]; differences: Difference[]; entries: Entry[]; parts: Part[] }

/** Why a difference is still pending; empty when it can be booked or needs nothing */
export function pending(d: Difference) {
  if (d.booked !== null) return 'It has its entry'
  if (d.amount === null) return 'No approved exchange rate for that day'
  if (d.amount === 0) return 'No difference'
  if (!d.rule) return 'Pending: no approved rule of Finance'
  return d.small ? 'Too small to book' : ''
}
export const partKey = (p: Part) => `${p.adjustment_id} ${p.code}`
export const search = (parts: Part[], state: string, words: string) => {
  const w = words.trim().toLowerCase()
  const text = (p: Part) => [p.adjustment_no, p.declaration_no, p.account, p.entry_no].join(' ').toLowerCase()
  return parts.filter(p => (!state || p.state === state) && text(p).includes(w))
}
export const toFile = (parts: Part[], label: (code: string) => string) =>
  parts.map(p => ({
    ...{ DECLARATION: p.declaration_no ?? '', LINE: p.line_no, ADJUSTMENT: p.adjustment_no, AMOUNT: label(p.code) },
    ...{ 'OF CUSTOMS': p.source_amount, 'CURRENCY OF CUSTOMS': p.source_currency },
    ...{ 'FOR THE BOOKS': p.amount, CURRENCY: p.currency, ACCOUNT: p.account ?? '', ENTRY: p.entry_no ?? '' },
    ...{ 'NEEDED ON THE ACCOUNT': p.needed ?? '', 'IN THE BOOKS': p.in_books ?? '' },
    ...{ 'CONFIRMED BY FINANCE': p.answered_on ?? '', RESULT: nameIn(PART_STATES, p.state) },
  }))
/** An entry as the accounting program reads it: two rows, the same amount on each side */
export const forTheBooks = (entries: Entry[]) =>
  entries
    .filter(e => e.status === 'APPROVED')
    .flatMap(e =>
      [e.debit_account, e.credit_account].map((account, i) => ({
        ...{
          DAY: e.booked_on,
          ACCOUNT: account,
          DEBIT: i ? 0 : Math.abs(e.amount),
          CREDIT: i ? Math.abs(e.amount) : 0,
        },
        ...{ CURRENCY: e.currency, TEXT: `${e.settlement_no} ${e.reference}` },
      })),
    )

export const newRule = (): Values => ({ valid_from: todayIso(), booked_when: 'MONTH_END', smallest: '0.01' })
export const ruleFields: FieldSpec[] = [
  { key: 'valid_from', label: 'VALID FROM', kind: 'day', required: true },
  { key: 'loss_account', label: 'ACCOUNT OF A LOSS', required: true, max: 100 },
  { key: 'gain_account', label: 'ACCOUNT OF A GAIN', required: true, max: 100 },
  { key: 'other_account', label: 'ACCOUNT ON THE OTHER SIDE', required: true, max: 100 },
  { key: 'booked_when', label: 'DAY IN THE BOOKS', kind: 'choice', required: true, none: 'Choose', options: DAYS },
  { key: 'smallest', label: 'SMALLEST AMOUNT THAT IS BOOKED', kind: 'number', required: true },
  {
    ...{ key: 'basis', label: 'POLICY OR LETTER OF THE ACCOUNTANT', required: true, max: 1000 },
    hint: 'Name, number and day of the paper',
  },
]
/** What the window of a step asks for */
export const stepFields = (action: string): FieldSpec[] => [
  ...(action === 'POSTED'
    ? [{ key: 'reference', label: 'NUMBER OF THE ENTRY IN THE BOOKS', required: true, max: 200 }]
    : []),
  { key: 'note', label: 'NOTE', max: 2000, hint: 'Needed when another number replaces the first one' },
]

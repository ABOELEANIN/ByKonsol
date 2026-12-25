// Bills of service providers beside the price of the contract, as the database gives them.
import type { Offer } from './landed'

export type BillStatus = 'MATCHED' | 'DIFFERS' | 'DISPUTED' | 'ACCEPTED' | 'SETTLED' | 'WITHDRAWN'
export type BillAction = 'ACCEPT' | 'DISPUTE' | 'SETTLE' | 'WITHDRAW'
export type BillEvent = {
  id: number
  action: 'ENTERED' | BillAction
  amount: number | null
  reference: string | null
  note: string | null
  day: string
  by: string | null
}
export type Bill = {
  id: string
  bill_no: string
  billed_on: string
  consignment: string
  contract: string
  charge_code: string
  amount: number
  currency: string
  /** What the contract still gives for this work; empty when it cannot be worked out */
  expected: number | null
  tax: number | null
  /** What the tax of the contract gives; empty when the contract does not name one */
  tax_expected: number | null
  agreed: number | null
  status: BillStatus
  reason: string | null
  reference: string | null
  /** entered by the person who looks: another one has to accept it */
  mine: boolean
  events: BillEvent[]
}

export const BILL_STATUS: Record<BillStatus, { label: string; tone: 'good' | 'open' | 'gone' }> = {
  MATCHED: { label: 'Fits the contract', tone: 'good' },
  DIFFERS: { label: 'Differs from the contract', tone: 'open' },
  DISPUTED: { label: 'In dispute', tone: 'open' },
  ACCEPTED: { label: 'Difference accepted', tone: 'good' },
  SETTLED: { label: 'Agreed', tone: 'good' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'gone' },
}
export const BILL_EVENT: Record<BillEvent['action'], string> = {
  ENTERED: 'Entered',
  ACCEPT: 'Difference accepted',
  DISPUTE: 'Put in dispute',
  SETTLE: 'Agreed',
  WITHDRAW: 'Withdrawn',
}
export const BILL_ACTION: Record<BillAction, string> = {
  ACCEPT: 'ACCEPT',
  DISPUTE: 'DISPUTE',
  SETTLE: 'ENTER AGREEMENT',
  WITHDRAW: 'WITHDRAW',
}
const STEPS: Record<BillStatus, BillAction[]> = {
  MATCHED: ['WITHDRAW'],
  DIFFERS: ['ACCEPT', 'DISPUTE', 'WITHDRAW'],
  DISPUTED: ['SETTLE', 'ACCEPT', 'WITHDRAW'],
  ACCEPTED: ['WITHDRAW'],
  SETTLED: ['WITHDRAW'],
  WITHDRAWN: [],
}
/** The steps that fit the bill as it is now */
export const billSteps = (b: Pick<Bill, 'status'>) => STEPS[b.status]
/** How much more, or less, was billed than the contract gives */
export const billGap = (b: Pick<Bill, 'amount' | 'expected'>) =>
  b.expected === null ? null : Number((b.amount - b.expected).toFixed(2))
/** The same for the tax; a contract that names none has nothing to compare */
export const taxGap = (b: Pick<Bill, 'tax' | 'tax_expected'>) =>
  b.tax_expected === null ? null : Number(((b.tax ?? 0) - b.tax_expected).toFixed(2))

export type BillForm = Record<
  | ('price_id' | 'consignment' | 'contract' | 'currency' | 'bill_no' | 'billed_on' | 'amount' | 'note')
  | ('tax' | 'tax_pct'),
  string
>
export const billForm = (o: Offer, consignment: string, today: string): BillForm => ({
  ...{ price_id: o.price_id, consignment, contract: `${o.contract} · ${o.charge_code}`, currency: o.currency || '' },
  ...{ bill_no: '', billed_on: today, amount: '', note: '', tax: '', tax_pct: String(o.tax_pct ?? '') },
})
export type StepForm = { id: string; bill_no: string; action: BillAction } & Record<
  'note' | 'reference' | 'agreed',
  string
>
export const stepForm = (b: Pick<Bill, 'id' | 'bill_no'>, action: BillAction): StepForm => ({
  ...{ id: b.id, bill_no: b.bill_no, action, note: '', reference: '', agreed: '' },
})

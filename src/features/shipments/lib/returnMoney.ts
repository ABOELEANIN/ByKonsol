// The money of a return (docs/adr/0117): what the goods are worth, and the credit or debit notes. From public.fn_return_money.
import type { FieldSpec, Values } from '@/features/customs/fields'

export type ReturnNote = {
  id: string
  kind: 'CREDIT' | 'DEBIT'
  no: string
  on: string
  amount: number
  currency: string
  note: string | null
  settled_on: string | null
  settled_how: 'PAID' | 'OFFSET' | null
  settled_ref: string | null
  by: string | null
  /** Why it was removed; it stays in the list with its reason */
  removed: string | null
}
export type ReturnMoney = {
  side: 'VENDOR' | 'CUSTOMER'
  party: string | null
  state: 'WAIT' | 'NOTE' | 'SETTLE' | 'DONE'
  today: string
  may: boolean
  /** At the prices of the first order, and what the notes say of it */
  worth: { currency: string; amount: number; noted: number }[]
  notes: ReturnNote[]
}

export const KIND: Record<ReturnNote['kind'], string> = { CREDIT: 'Credit note', DEBIT: 'Debit note' }
export const HOW: Record<'PAID' | 'OFFSET', string> = { PAID: 'Paid', OFFSET: 'Set off against another invoice' }
export const STATE: Record<ReturnMoney['state'], string> = {
  WAIT: 'Waits for the goods',
  NOTE: 'The credit or debit note is missing',
  SETTLE: 'The note is not paid or set off yet',
  DONE: 'Paid or set off',
}
export const HINT: Record<ReturnMoney['side'], string> = {
  VENDOR: 'The goods went back to the vendor, so the vendor owes the money.',
  CUSTOMER: 'The goods came back from the customer, so your organization owes the money.',
}

export const money = (n: number, currency: string) =>
  `${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
/** What no note covers yet; below 0 the notes say more than the goods are worth */
export const openWorth = (w: ReturnMoney['worth'][number]) => Math.round((w.amount - w.noted) * 100) / 100
/** The currencies whose notes say more than the goods are worth, or that the order does not have */
export const tooMuch = (m: ReturnMoney) =>
  m.worth.some(w => openWorth(w) < 0) ||
  m.notes.some(n => !n.removed && !m.worth.some(w => w.currency === n.currency && w.amount > 0))

const options = (list: Record<string, string>) => Object.entries(list).map(([value, label]) => ({ value, label }))

/** A new note starts with what is still open */
export function noteForm(m: ReturnMoney): Values {
  const open = m.worth.find(w => openWorth(w) > 0) ?? m.worth[0]
  return {
    ...{ id: crypto.randomUUID(), action: 'ADD', kind: 'CREDIT', no: '', on: m.today, note: '' },
    amount: open && openWorth(open) > 0 ? String(openWorth(open)) : '',
    currency: open?.currency ?? '',
  }
}
export const NOTE_FIELDS: FieldSpec[] = [
  { key: 'kind', label: 'KIND OF NOTE', kind: 'choice', required: true, options: options(KIND) },
  { key: 'no', label: 'NUMBER OF THE NOTE', required: true, max: 100 },
  { key: 'on', label: 'DAY OF THE NOTE', kind: 'day', required: true },
  { key: 'amount', label: 'AMOUNT', kind: 'number', required: true },
]
export const MORE_FIELDS: FieldSpec[] = [{ key: 'note', label: 'NOTE', kind: 'long', max: 1000 }]

export const settleForm = (n: ReturnNote, today: string): Values => ({
  ...{ id: n.id, action: 'SETTLE', on: today, how: 'PAID', ref: '' },
})
export const SETTLE_FIELDS: FieldSpec[] = [
  { key: 'on', label: 'DAY', kind: 'day', required: true },
  { key: 'how', label: 'PAID OR SET OFF', kind: 'choice', required: true, options: options(HOW) },
  { key: 'ref', label: 'NUMBER OF THE PAYMENT OR INVOICE', max: 100 },
]

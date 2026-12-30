// The form of an invoice of a service provider: its lines, and what they come to
import { add, minus, percentOf, times } from '@/shared/lib/exact'
import type { Cost, InvoiceRow, Job, Price } from './provider'

export type Line = {
  id: number
  job: string
  job_no: string
  ref: string
  shipment: string | null
  description: string
  qty: number
  price: number
  tax: number | null
  net: number
  cost: string | null
  key: string | null
  agreed: number | null
  paid_out: boolean
}
export type Invoice = InvoiceRow & {
  side: 'PROVIDER' | 'CUSTOMER'
  note: string | null
  tax_paper: string | null
  due_days: number
  reason: string | null
  sent: string | null
  decided: string | null
  decided_by: string | null
  lines: Line[]
  payments: { id: string; on: string; amount: number; reference: string | null }[]
}
/** A job of the customer that can go on the invoice */
export type Billable = {
  id: string
  no: string
  ref: string
  status: string
  prices: Price[]
  costs: Pick<Cost, 'id' | 'description' | 'amount' | 'currency'>[]
  invoiced: string | null
}

export type FormLine = {
  at: number
  job: string
  description: string
  qty: string
  price: string
  tax: string
  cost: string
  key: string
  agreed: string
}
export type Form = {
  id: string
  customer: string
  no: string
  tax_paper: string
  due_days: string
  currency: string
  note: string
  lines: FormLine[]
}
let last = 0
const newLine = (of: Partial<FormLine>): FormLine => ({
  ...{ at: ++last, job: '', description: '', qty: '1', price: '', tax: '', cost: '', key: '', agreed: '' },
  ...of,
})
export const emptyForm = (customer: string): Form => ({
  ...{ id: '', customer, no: '', tax_paper: '', due_days: '30', currency: 'EGP', note: '', lines: [] },
})
export const formOf = (i: Invoice): Form => ({
  ...{ id: i.id, customer: i.customer_id, no: i.no ?? '', tax_paper: i.tax_paper ?? '' },
  ...{ due_days: String(i.due_days), currency: i.currency, note: i.note ?? '' },
  lines: i.lines.map(l =>
    newLine({
      ...{ job: l.job, description: l.description, qty: String(l.qty), price: String(l.price) },
      ...{ tax: l.tax === null ? '' : String(l.tax), cost: l.cost ?? '', key: l.key ?? '' },
      agreed: l.agreed === null ? '' : String(l.agreed),
    }),
  ),
})

/** The lines that a job brings along: its agreed prices, and the money paid out for the customer in this currency */
export const linesOf = (job: Billable, currency: string, there: FormLine[]): FormLine[] => {
  const has = (key: 'key' | 'cost', id: string) => there.some(l => l[key] === id && l.job === job.id)
  const prices = job.prices
    .filter(p => p.currency === currency && !has('key', p.key))
    .map(p =>
      newLine({
        ...{ job: job.id, description: [p.name, p.code].filter(Boolean).join(' · '), qty: String(p.quantity ?? 1) },
        ...{ price: String(p.price), key: p.key, agreed: String(p.price) },
      }),
    )
  const costs = job.costs
    .filter(c => c.currency === currency && !has('cost', c.id))
    .map(c =>
      newLine({ job: job.id, description: c.description, qty: '1', price: String(c.amount), tax: '0', cost: c.id }),
    )
  return prices.length + costs.length ? [...prices, ...costs] : [newLine({ job: job.id })]
}

/** What was typed, when it is a plain number; else nothing */
const number = (s: string) => {
  const typed = s.trim()
  return /^\d[\d.]*$/.test(typed) && Number.isFinite(Number(typed)) ? typed : '0'
}
export const netOf = (l: Pick<FormLine, 'qty' | 'price'>) => times(number(l.qty), number(l.price))
/** Net, tax and total, each line rounded to the cent as the database does */
export function sums(lines: FormLine[]) {
  const net = add(lines.map(netOf))
  const tax = add(lines.map(l => percentOf(netOf(l), number(l.tax))))
  return { net, tax, total: add([net, tax]) }
}
/** The invoice as the database takes it */
export const toSave = (f: Form) => ({
  ...{ id: f.id, customer: f.customer, no: f.no, tax_paper: f.tax_paper, due_days: f.due_days },
  ...{ currency: f.currency, note: f.note },
  lines: f.lines.map(({ job, description, qty, price, tax, cost, key }) => ({
    ...{ job, description, qty, price, tax, cost, key },
  })),
})

/** What was invoiced and what it cost, for each currency: two currencies are never added up */
export function result(job: Pick<Job, 'costs' | 'invoices'>) {
  const sent = (job.invoices ?? []).filter(i => i.status !== 'DRAFT' && i.status !== 'CANCELLED')
  const costs = job.costs ?? []
  return [...new Set([...sent, ...costs].map(x => x.currency))].sort().map(currency => {
    const invoiced = add(sent.filter(i => i.currency === currency).map(i => i.here))
    const spent = add(costs.filter(c => c.currency === currency).map(c => c.amount))
    return { currency, invoiced, spent, left: minus(invoiced, [spent]) }
  })
}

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
  /** A line of a claim request: where and to whom it was paid, its receipt, and what became of it */
  node?: string | null
  party?: string | null
  receipt?: string | null
  on?: string | null
  file?: string | null
  path?: string | null
  expected?: number | null
  /** It is a kind of cost of the customer, so it can go into the landed cost */
  charge?: boolean
  refused?: string | null
  landed?: boolean
  landed_why?: string | null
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
  shipment: string
  no: string
  ref: string
  status: string
  prices: Price[]
  /** Money paid for the customer that is not claimed yet */
  costs: Omit<Cost, 'rebill' | 'invoice'>[]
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
  shipment: string
  no: string
  tax_paper: string
  due_days: string
  currency: string
  note: string
  lines: FormLine[]
}
/** The shipments of these jobs, each once, with the invoices that they have already */
export const shipmentsOf = (jobs: Billable[]) =>
  [...new Map(jobs.map(j => [j.shipment, j.ref]))].map(([id, ref]) => {
    const invoiced = jobs.flatMap(j => (j.shipment === id && j.invoiced ? j.invoiced.split(', ') : []))
    return { id, ref, invoiced: [...new Set(invoiced)].join(', ') }
  })
/** The shipment to begin with: the one of the job from which the form was opened, or the only one there is */
export const firstShipment = (jobs: Billable[], job?: string) => {
  const all = shipmentsOf(jobs)
  return jobs.find(j => j.id === job)?.shipment ?? (all.length === 1 ? all[0].id : '')
}
let last = 0
const newLine = (of: Partial<FormLine>): FormLine => ({
  ...{ at: ++last, job: '', description: '', qty: '1', price: '', tax: '', cost: '', key: '', agreed: '' },
  ...of,
})
export const emptyForm = (customer: string): Form => ({
  ...{ id: '', customer, shipment: '', no: '', tax_paper: '', due_days: '30', currency: 'EGP', note: '', lines: [] },
})
export const formOf = (i: Invoice): Form => ({
  ...{ id: i.id, customer: i.customer_id, shipment: i.shipment, no: i.no ?? '', tax_paper: i.tax_paper ?? '' },
  ...{ due_days: String(i.due_days), currency: i.currency, note: i.note ?? '' },
  lines: i.lines.map(l =>
    newLine({
      ...{ job: l.job, description: l.description, qty: String(l.qty), price: String(l.price) },
      ...{ tax: l.tax === null ? '' : String(l.tax), cost: l.cost ?? '', key: l.key ?? '' },
      agreed: l.agreed === null ? '' : String(l.agreed),
    }),
  ),
})

/** The lines that a job brings along: its agreed prices in this currency */
export const linesOf = (job: Billable, currency: string, there: FormLine[]): FormLine[] => {
  const has = (key: string) => there.some(l => l.key === key && l.job === job.id)
  const prices = job.prices
    .filter(p => p.currency === currency && !has(p.key))
    .map(p =>
      newLine({
        ...{ job: job.id, description: [p.name, p.code].filter(Boolean).join(' · '), qty: String(p.quantity ?? 1) },
        ...{ price: String(p.price), key: p.key, agreed: String(p.price) },
      }),
    )
  return prices.length ? prices : [newLine({ job: job.id })]
}

type Claimable = Billable['costs'][number] & { job: string; job_no: string; ref: string }
/** Every cost that can go on a claim request in this currency */
export const toClaim = (jobs: Billable[], currency: string): Claimable[] =>
  jobs.flatMap(j =>
    j.costs.filter(c => c.currency === currency).map(c => ({ ...c, job: j.id, job_no: j.no, ref: j.ref })),
  )
/** A claim request as the database takes it: each line is one cost, with the amount that was paid */
export const claimToSave = (
  f: { id: string; customer: string; shipment: string; currency: string; due_days: string; note: string },
  costs: Claimable[],
) => ({
  ...{ ...f, kind: 'CLAIM' },
  lines: costs.map(c => ({ job: c.job, cost: c.id, description: c.description, qty: '1', price: String(c.amount) })),
})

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
  ...{ id: f.id, customer: f.customer, shipment: f.shipment, no: f.no, tax_paper: f.tax_paper, due_days: f.due_days },
  ...{ currency: f.currency, note: f.note },
  lines: f.lines.map(({ job, description, qty, price, tax, cost, key }) => ({
    ...{ job, description, qty, price, tax, cost, key },
  })),
})

/** What was invoiced or claimed and what it cost, for each currency: two currencies are never added up */
export function result(job: Pick<Job, 'costs' | 'invoices'>) {
  const sent = (job.invoices ?? []).filter(i => i.status !== 'DRAFT' && i.status !== 'CANCELLED')
  const costs = job.costs ?? []
  return [...new Set([...sent, ...costs].map(x => x.currency))].sort().map(currency => {
    const invoiced = add(sent.filter(i => i.currency === currency).map(i => i.here))
    const spent = add(costs.filter(c => c.currency === currency).map(c => c.amount))
    return { currency, invoiced, spent, left: minus(invoiced, [spent]) }
  })
}

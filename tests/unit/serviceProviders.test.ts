// The portals of the logistics service providers (docs/adr/0079): what an invoice comes to, which lines a job brings along,
// between which points a job goes, and what a portal says about its jobs and money.
import { describe, expect, it } from 'vitest'
import {
  emptyForm,
  formOf,
  linesOf,
  result,
  sums,
  toSave,
  type Billable,
  type Invoice,
} from '@/features/providers/lib/invoice'
import {
  customersOf,
  factsOf,
  summary,
  waitsFor,
  wayOf,
  type Home,
  type InvoiceRow,
  type Job,
  type JobRow,
  type Step,
} from '@/features/providers/lib/provider'
import { fromBox, toBox } from '@/shared/lib/when'

const step = (code: string, on: string | null, needed = true) => ({ code, on, needed }) as Step
const job = (more: Partial<JobRow>) =>
  ({ status: 'OPEN', steps: [], trips: 0, customer: 'Nile', customer_id: 'n', next_trip: null, ...more }) as JobRow
const bill = (more: Partial<InvoiceRow>) =>
  ({
    status: 'SENT',
    currency: 'EGP',
    total: 100,
    paid: 0,
    customer: 'Nile',
    customer_id: 'n',
    late: false,
    ...more,
  }) as InvoiceRow
const home = (jobs: JobRow[], invoices: InvoiceRow[] | null): Home => ({ money: !!invoices, jobs, invoices })

const paid = { supplier: null, paper: null, on: '2026-12-20' }
const billable: Billable = {
  ...{ id: 'j1', shipment: 's1', no: 'TRK-0001', ref: 'S-1', status: 'DONE', invoiced: null },
  prices: [
    {
      key: 'a',
      name: 'Truck',
      code: 'TRGCDV-AX03',
      basis: 'TRUCK',
      price: 4500,
      quantity: 2,
      currency: 'EGP',
      source: 'C-1',
    },
    {
      key: 'b',
      name: 'Sea freight',
      code: null,
      basis: 'SHIPMENT',
      price: 900,
      quantity: null,
      currency: 'USD',
      source: null,
    },
  ],
  costs: [
    { ...paid, id: 'c', description: 'Toll', amount: 250.5, currency: 'EGP' },
    { ...paid, id: 'd', description: 'Terminal', amount: 10, currency: 'USD' },
  ],
}

describe('the invoice of a service provider', () => {
  it('a job brings its agreed prices in the currency of the invoice; money paid for the customer is claimed', () => {
    const lines = linesOf(billable, 'EGP', [])
    expect(lines.map(l => [l.description, l.qty, l.price, l.tax, l.key, l.cost])).toEqual([
      ['Truck · TRGCDV-AX03', '2', '4500', '', 'a', ''],
    ])
    expect(linesOf(billable, 'USD', []).map(l => l.description)).toEqual(['Sea freight'])
  })
  it('what is on the invoice already does not come twice; then one empty line of the job comes', () => {
    const there = linesOf(billable, 'EGP', [])
    expect(linesOf(billable, 'EGP', there)).toMatchObject([
      { job: 'j1', description: '', price: '', key: '', cost: '' },
    ])
  })
  it('net, tax and total, each line rounded to the cent; a number that is none counts as nothing', () => {
    const line = linesOf(billable, 'EGP', [])[0]
    const of = (qty: string, price: string, tax: string) => ({ ...line, qty, price, tax })
    expect(sums([of('3', '33.335', '14'), of('1', '0.1', '14'), of('x', '10', '14')])).toEqual({
      ...{ net: 100.11, tax: 14.01, total: 114.12 },
    })
    expect(sums([])).toEqual({ net: 0, tax: 0, total: 0 })
  })
  it('a draft that is opened again is saved the way it was', () => {
    const draft = {
      ...{
        id: 'i',
        customer_id: 'n',
        shipment: 's1',
        no: null,
        tax_paper: null,
        due_days: 15,
        currency: 'EGP',
        note: 'Thanks',
      },
      lines: [
        { job: 'j1', description: 'Truck', qty: 2, price: 5000, tax: null, cost: null, key: 'a', agreed: 4500 },
        { job: 'j1', description: 'Toll', qty: 1, price: 250.5, tax: 0, cost: 'c', key: null, agreed: null },
      ],
    } as unknown as Invoice
    expect(formOf(draft).lines.map(l => l.agreed)).toEqual(['4500', ''])
    expect(toSave(formOf(draft))).toEqual({
      ...{
        id: 'i',
        customer: 'n',
        shipment: 's1',
        no: '',
        tax_paper: '',
        due_days: '15',
        currency: 'EGP',
        note: 'Thanks',
      },
      lines: [
        { job: 'j1', description: 'Truck', qty: '2', price: '5000', tax: '', cost: '', key: 'a' },
        { job: 'j1', description: 'Toll', qty: '1', price: '250.5', tax: '0', cost: 'c', key: '' },
      ],
    })
    expect(emptyForm('n')).toMatchObject({ id: '', customer: 'n', due_days: '30', currency: 'EGP', lines: [] })
  })
  it('what a job brought in, for each currency, without drafts and cancelled invoices', () => {
    const inv = (status: string, currency: string, here: number) => ({ ...bill({ currency }), status, here })
    const costs = [
      { currency: 'EGP', amount: 300.1 },
      { currency: 'USD', amount: 5 },
    ]
    const invoices = [inv('SENT', 'EGP', 1000), inv('DRAFT', 'EGP', 77), inv('CANCELLED', 'EGP', 88)]
    expect(result({ costs, invoices } as unknown as Job)).toEqual([
      { currency: 'EGP', invoiced: 1000, spent: 300.1, left: 699.9 },
      { currency: 'USD', invoiced: 0, spent: 5, left: -5 },
    ])
    expect(result({})).toEqual([])
  })
})

describe('the jobs of a service provider', () => {
  const route = [
    ...[
      { point: 'OFC', place: 'Factory' },
      { point: 'POL', place: 'Port A' },
    ],
    ...[
      { point: 'POD', place: 'Port B' },
      { point: 'DFC', place: 'Warehouse' },
    ],
  ]
  it('a trucker drives between port and facility, a forwarder between the ports', () => {
    expect(wayOf({ route, module: 'FIN' }, 'TRKR')).toEqual(['Port B', 'Warehouse'])
    expect(wayOf({ route, module: 'FOU' }, 'TRKR')).toEqual(['Factory', 'Port A'])
    expect(wayOf({ route, module: 'LIN' }, 'TRKR')).toEqual(['Factory', 'Warehouse'])
    expect(wayOf({ route, module: 'FIN' }, 'FFWD')).toEqual(['Port A', 'Port B'])
    expect(wayOf({ route: null, module: 'FIN' }, 'BRKR')).toEqual(['—', '—'])
  })
  it('says what a job waits for', () => {
    expect(waitsFor(job({ status: 'NEW' }), 'BRKR')).toBe('Accept or refuse it')
    expect(
      waitsFor(
        job({ steps: [step('FILED', '2026-01-01'), step('INSPECTED', null, false), step('RELEASED', null)] }),
        'BRKR',
      ),
    ).toBe('Goods released by customs')
    expect([waitsFor(job({}), 'TRKR'), waitsFor(job({ trips: 2 }), 'TRKR')]).toEqual(['Plan the trips', 'Next trip'])
    expect(waitsFor(job({ ready: true }), 'TRKR')).toBe('Finish the job')
    expect(waitsFor(job({ status: 'DONE', invoiced: false }), 'FFWD')).toBe('Write the invoice')
    // who may not see money is not asked for an invoice
    expect(waitsFor(job({ status: 'DONE', invoiced: null }), 'FFWD')).toBe('—')
  })
  it('counts jobs, and never adds up two currencies', () => {
    const jobs = [
      ...[job({ status: 'NEW' }), job({ next_trip: '2026-01-01' }), job({ next_trip: '2026-01-05' })],
      ...[job({ status: 'DONE', invoiced: false }), job({ status: 'DONE', invoiced: true })],
    ]
    const invoices = [
      ...[bill({ total: 100, paid: 40, late: true }), bill({ currency: 'USD', total: 7 })],
      ...[bill({ status: 'DRAFT' }), bill({ status: 'PAID', paid: 100 })],
    ]
    expect(summary(home(jobs, invoices), '2026-01-05')).toMatchObject({
      ...{ waiting: 1, open: 2, late: 1, toInvoice: 1, lateInvoices: 1, owed: ['60.00 EGP', '7.00 USD'] },
    })
  })
  it('the customers by name, with what they owe and paid', () => {
    const jobs = [job({}), job({ status: 'DONE' }), job({ customer: 'Alpha', customer_id: 'a' })]
    const invoices = [bill({ paid: 40 }), bill({ status: 'PAID', total: 9, paid: 9 }), bill({ status: 'DRAFT' })]
    expect(customersOf(home(jobs, invoices))).toEqual([
      { id: 'a', name: 'Alpha', open: 1, done: 0, owed: [], paid: [] },
      { id: 'n', name: 'Nile', open: 1, done: 1, owed: ['60.00 EGP'], paid: ['49.00 EGP'] },
    ])
  })
  it('leaves out what is not known of the shipment', () => {
    const facts = factsOf({
      module: 'FIN',
      mot: 'OFCL',
      route: route.slice(1, 3),
      acids: [{ name: 'x', no: '1' }],
    } as unknown as Job)
    expect(facts).toEqual([
      ...[
        ['Mode', 'FIN · OFCL'],
        ['Port of loading', 'Port A'],
        ['Port of discharge', 'Port B'],
        ['ACID', '1'],
      ],
    ])
  })
  it('a moment goes to the box and back', () => {
    expect(fromBox(toBox('2026-01-02T03:04:00.000Z'))).toBe('2026-01-02T03:04:00.000Z')
    expect([fromBox(''), toBox(null)]).toEqual(['', ''])
  })
})

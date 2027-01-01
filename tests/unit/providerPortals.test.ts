// @vitest-environment jsdom
// The screens of the portals of the logistics service providers (docs/adr/0079): jobs, steps, trips, trucks and drivers, costs,
// invoices and payments, the invoices at the customer, and the card SERVICE PROVIDERS of a shipment.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BillsClient } from '@/features/providers/components/BillsClient'
import { InvoicePage } from '@/features/providers/components/InvoicePage'
import { JobPage } from '@/features/providers/components/JobPage'
import { NewInvoice } from '@/features/providers/components/NewInvoice'
import { ProviderPortal } from '@/features/providers/components/ProviderPortal'
import WorkCard from '@/features/providers/components/WorkCard'
import type { Billable, Invoice, Line } from '@/features/providers/lib/invoice'
import type { Fleet, Home, InvoiceRow, Job, JobRow, Step, Trip, Work } from '@/features/providers/lib/provider'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'
import { chooseVehicle, VEHICLES } from './support/vehicles'

const now = vi.hoisted(() => ({ db: null as unknown, push: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: now.push }),
  usePathname: () => '/provider/trucker',
  useSearchParams: () => new URLSearchParams(),
}))

let calls: ReturnType<typeof fakeDb>
const db = (answers: Record<string, unknown> = {}) => {
  calls = fakeDb(answers)
  now.db = calls.db
}
const sent = (fn: string) => calls.last(`rpc.${fn}`, 'call')
const refused = (message: string) => ({ error: { message } })
beforeEach(() => {
  db()
  now.push.mockClear()
  document.body.replaceChildren()
})

const step = (code: string, more: Partial<Step> = {}): Step => ({
  ...{ code, needed: true, paper: false, id: null, on: null, reference: null, note: null, by: null },
  ...more,
})
const filed = step('FILED', { id: 7, on: '2026-12-20T08:00:00Z', reference: 'DEC-1', note: 'Green lane', by: 'Mona' })
const trip = (more: Partial<Trip> = {}): Trip => ({
  ...{ id: 't1', vehicle: 'v1', plate: 'ABC 123', truck: 'TRGCDV-AX03', driver: 'd1', driver_name: 'Omar' },
  ...{ phone: '+20 100 000', unit: 'CONT-1', planned: '2026-01-05', loaded: null, delivered: null },
  ...{ waybill: null, receiver: null, note: null, ...more },
})
const row = (more: Partial<InvoiceRow> = {}): InvoiceRow => ({
  ...{
    id: 'i1',
    kind: 'INVOICE',
    no: 'INV-1',
    status: 'SENT',
    provider: 'Delta Road',
    customer: 'Nile',
    customer_id: 'n',
    shipment: 's1',
    ref: 'S-1',
  },
  ...{ issued: '2026-12-01', due: '2026-12-31', late: false, currency: 'EGP', net: 100, tax: 14, total: 114, paid: 0 },
  jobs: [{ id: 'j1', kind: 'TRKR', no: 'TRK-1', ref: 'S-1' }],
  ...more,
})
const job = (more: Partial<Job> = {}): Job => ({
  ...{ id: 'j1', no: 'CLR-1', kind: 'BRKR', status: 'OPEN', reason: null, asked: null, own_ref: null, own_note: null },
  ...{ responsible: null, given: '2026-12-01T08:00:00Z', customer: 'Nile', customer_id: 'n', money: false },
  ...{ ready: false, people: [{ id: 'p1', name: 'Mona' }], steps: [], trips: [], ref: 'S-1', module: 'FIN' },
  ...{ mot: 'OFCL', route: [{ point: 'POL', place: 'Shanghai' }], booking: null, goods: [] },
  ...more,
})

describe('the portal', () => {
  const list = (more: Partial<JobRow>): JobRow => ({
    ...{ id: 'j1', no: 'TRK-1', status: 'OPEN', ref: 'S-1', module: 'FIN', mot: 'OFCL', customer: 'Nile' },
    ...{ customer_id: 'n', route: null, equipment: null, given: '2026-12-01', etd: null, eta: '2026-12-09T00:00:00Z' },
    ...{ own_ref: null, responsible: null, steps: null, trips: 0, delivered: 0, next_trip: null, ready: false },
    ...{ invoiced: null, booking: null },
    ...more,
  })
  const home: Home = {
    money: true,
    jobs: [
      list({ status: 'NEW', own_ref: 'MY-9' }),
      list({ id: 'j2', trips: 2, delivered: 1, next_trip: '2026-01-01', equipment: '1 x CNDYGP-40HC' }),
      list({ id: 'j3', status: 'DONE', invoiced: false }),
    ],
    invoices: [row(), row({ id: 'i2', no: null, status: 'DRAFT' }), row({ id: 'i3', status: 'ACCEPTED', late: true })],
  }

  it('of a trucker has jobs, invoices and customers, and says what is late', async () => {
    const page = await partOf(ProviderPortal, { kind: 'TRKR', home, organization: 'Delta Road' })
    for (const said of ['Accept or refuse it', 'Next trip', '1 / 2', 'Write the invoice', 'MY-9', '1 x CNDYGP-40HC'])
      expect(page.text()).toContain(said)
    await page.press('INVOICES')
    expect(page.text()).toContain('Draft')
    expect(page.at.querySelector('a[href="/provider/invoices/new"]')).not.toBeNull()
    await page.press('CUSTOMERS')
    expect(page.text()).toContain('228.00 EGP')
  })

  it('leads to the booking whose details the customer waits for', async () => {
    const jobs = [list({ booking: 's1', ready: true }), list({ id: 'j2' })]
    const page = await partOf(ProviderPortal, {
      ...{ kind: 'FFWD', home: { ...home, jobs, invoices: [] }, organization: 'Lotus' },
    })
    expect(page.at.querySelector('a[href="/portal/bookings/s1"]')?.textContent).toBe('Add the booking details')
    expect(page.text()).toContain('Booking details to add')
    const open = await partOf(JobPage, { first: job({ kind: 'FFWD', booking: 's1', to_book: true }) })
    expect(open.at.querySelector('a[href="/portal/bookings/s1"]')?.textContent).toBe('ADD THE BOOKING DETAILS')
  })

  it('without the right to see money has no invoices and no amounts', async () => {
    const closed: Home = { money: false, jobs: [], invoices: null }
    const none = { kind: 'BRKR' as const, home: closed, organization: 'Lighthouse' }
    const page = await partOf(ProviderPortal, none)
    expect(page.text()).toContain('No jobs yet')
    expect(page.button('INVOICES')).toBeUndefined()
    expect(page.button('TRUCKS & DRIVERS')).toBeUndefined()
    await page.press('CUSTOMERS')
    expect(page.text()).toContain('No customers yet')
    await page.show({ ...none, home: { ...closed, jobs: [list({})] } })
    expect(page.text()).toContain('Nile')
    expect(page.text()).not.toContain('NEW INVOICE')
  })

  it('money without any job or invoice', async () => {
    const page = await partOf(ProviderPortal, {
      ...{ kind: 'FFWD', home: { money: true, jobs: [], invoices: [] }, organization: 'Sea House' },
    })
    await page.press('INVOICES')
    expect(page.text()).toContain('No invoices yet')
  })

  const fleet: Fleet = {
    trucks: [
      {
        id: 'v1',
        plate: 'ABC 123',
        truck: 'TRGCDV-AX03',
        kg: 25000,
        until: '2020-01-01',
        active: true,
        note: null,
        on_road: false,
      },
      { id: 'v2', plate: 'OFF 1', truck: null, kg: null, until: null, active: false, note: 'Sold', on_road: false },
    ],
    drivers: [
      { id: 'd1', name: 'Omar', phone: null, licence: 'L-1', until: null, active: true, on_road: true },
      { id: 'd2', name: 'Samir', phone: '+20', licence: null, until: '2099-01-01', active: true, on_road: false },
    ],
  }
  it('keeps the trucks and the drivers', async () => {
    db({
      'rpc.fn_provider_fleet': fleet,
      'rpc.fn_provider_truck_save': 'v3',
      'rpc.fn_provider_driver_save': 'd1',
      'rpc.fn_vehicles': VEHICLES,
    })
    const page = await partOf(ProviderPortal, { kind: 'TRKR', home, organization: 'Delta Road' })
    await page.press('TRUCKS & DRIVERS')
    for (const said of ['LICENCE ENDED', 'SWITCHED OFF', 'ON THE ROAD', 'AVAILABLE'])
      expect(page.text()).toContain(said)
    await page.press('+ NEW TRUCK')
    await page.fill('PLATE NUMBER', 'NEW 7')
    await chooseVehicle(page, 'TRGCDS')
    await page.fill('CARRIES UP TO', '9000')
    await page.press('Can be planned for new trips')
    await page.press('SAVE')
    expect(sent('fn_provider_truck_save')).toEqual({
      p: { id: '', plate: 'NEW 7', truck: 'TRGCDS-AX03', kg: '9000', until: '', active: 'false', note: '' },
    })
    await page.press('+ NEW DRIVER')
    await page.fill('NAME', 'Hany')
    await page.fill('PHONE', '+20 1')
    calls.answers['rpc.fn_provider_driver_save'] = refused('This driver exists already')
    await page.press('SAVE')
    expect(sent('fn_provider_driver_save')).toMatchObject({ p: { id: '', name: 'Hany', phone: '+20 1' } })
    expect(page.text()).toContain('This driver exists already')
    expect(page.button('SAVE')).toBeDefined()
  })

  it('says why the fleet cannot be read, and that there is none yet', async () => {
    db({ 'rpc.fn_provider_fleet': refused('Not allowed') })
    const page = await partOf(ProviderPortal, { kind: 'TRKR', home, organization: 'Delta Road' })
    await page.press('TRUCKS & DRIVERS')
    expect(page.text()).toContain('Not allowed')
    await page.leave()
    db({ 'rpc.fn_provider_fleet': { trucks: [], drivers: [], kinds: [] } })
    const empty = await partOf(ProviderPortal, { kind: 'TRKR', home, organization: 'Delta Road' })
    await empty.press('TRUCKS & DRIVERS')
    expect(empty.text()).toContain('No trucks yet')
    expect(empty.text()).toContain('No drivers yet')
  })
})

describe('a job', () => {
  it('is accepted, or refused with a reason', async () => {
    db({ 'rpc.fn_provider_job_answer': job({ status: 'REFUSED', reason: 'No truck free' }) })
    const page = await partOf(JobPage, { first: job({ status: 'NEW', asked: 'Before noon' }) })
    expect(page.text()).toContain('Before noon')
    await page.press('REFUSE')
    expect(page.button('REFUSE')?.disabled).toBe(true)
    await page.type('No truck free', '[aria-label=Reason]')
    await page.press('REFUSE')
    expect(sent('fn_provider_job_answer')).toEqual({ p_job: 'j1', p_yes: false, p_why: 'No truck free' })
    expect(page.text()).toContain('This job is not yours any more')
    await page.leave()
    db({ 'rpc.fn_provider_job_answer': job() })
    const other = await partOf(JobPage, { first: job({ status: 'NEW' }) })
    await other.press('ACCEPT')
    expect(sent('fn_provider_job_answer')).toEqual({ p_job: 'j1', p_yes: true })
    expect(other.button('ACCEPT')).toBeUndefined()
  })

  it('of a broker: steps are reported with their paper and taken back with a reason', async () => {
    const steps = [filed, step('DUTY_PAID', { needed: false, paper: true }), step('NEW_CODE')]
    db({ 'rpc.fn_provider_job_step': job({ steps }), 'rpc.fn_provider_job_step_undo': job({ steps }) })
    const goods = [{ name: 'Flour', qty: 3, uom: null }]
    const page = await partOf(JobPage, { first: job({ steps, goods, booking: 'b1' }) })
    for (const said of ['Declaration filed', 'DEC-1', 'When it applies', 'NEW_CODE', 'Flour', 'BOOKING', 'Shanghai'])
      expect(page.text()).toContain(said)
    await page.press('REPORT')
    await page.fill('DONE ON', '2026-12-21T10:00')
    await page.fill('NUMBER OF THE RECEIPT', 'R-5')
    await page.fill('NOTE FOR THE CUSTOMER', 'Paid')
    await page.press('SAVE')
    expect(sent('fn_provider_job_step')).toEqual({
      ...{ p_job: 'j1', p: { code: 'DUTY_PAID', at: '2026-12-21T08:00:00.000Z', reference: 'R-5', note: 'Paid' } },
    })
    await page.press('TAKE BACK')
    await page.type('Wrong paper', '[aria-label=Reason]')
    await page.press('TAKE BACK')
    expect(sent('fn_provider_job_step_undo')).toEqual({ p_event: 7, p_why: 'Wrong paper' })
  })

  it('is finished when all is reported, else with a reason, and opened again', async () => {
    db({ 'rpc.fn_provider_job_finish': job({ status: 'DONE' }) })
    const page = await partOf(JobPage, { first: job({ ready: true, steps: [filed] }) })
    await page.press('FINISH THE JOB')
    expect(sent('fn_provider_job_finish')).toEqual({ p_job: 'j1', p_done: true, p_why: undefined })
    expect(page.button('REPORT')).toBeUndefined()
    calls.answers['rpc.fn_provider_job_finish'] = job()
    await page.press('OPEN AGAIN')
    await page.type('One more paper', '[aria-label=Reason]')
    await page.press('OPEN AGAIN')
    expect(sent('fn_provider_job_finish')).toEqual({ p_job: 'j1', p_done: false, p_why: 'One more paper' })
    await page.press('FINISH WITHOUT ALL STEPS')
    await page.type('Customer cleared it', '[aria-label=Reason]')
    await page.press('FINISH WITHOUT ALL STEPS')
    expect(sent('fn_provider_job_finish')).toMatchObject({ p_done: true, p_why: 'Customer cleared it' })
  })

  it('has a reference, a person and a note of the own organization', async () => {
    db({ 'rpc.fn_provider_job_save': job({ own_ref: 'X-1' }) })
    const page = await partOf(JobPage, { first: job({ status: 'CANCELLED' }) })
    expect(page.button('SAVE')?.disabled).toBe(true)
    await page.fill('YOUR REFERENCE', 'X-1')
    await page.fill('DONE BY', 'p1')
    await page.fill('NOTE', 'Call first')
    await page.press('SAVE')
    expect(sent('fn_provider_job_save')).toEqual({
      ...{ p_job: 'j1', p: { own_ref: 'X-1', own_note: 'Call first', responsible: 'p1' } },
    })
  })

  const drivers = ['d1', 'd2'].map((id, i) => ({
    ...{ id, name: `Driver ${i}`, phone: null, licence: null, until: null, active: !i, on_road: false },
  }))
  const truck = { kg: null, until: null, note: null, on_road: false }
  const trucks = [
    { ...truck, id: 'v1', plate: 'ABC 123', truck: 'TRGCDV-AX03', active: false },
    { ...truck, id: 'v2', plate: 'XYZ 9', truck: null, active: true },
  ]
  it('of a trucker: trips are planned, changed and deleted before they are loaded', async () => {
    const trips = [
      ...[trip(), trip({ id: 't2', loaded: '2026-01-05T06:00:00Z', phone: null, driver_name: null })],
      trip({ id: 't3', loaded: '2026-01-05T06:00:00Z', delivered: '2026-01-05T09:00:00Z', receiver: 'Ali' }),
      trip({ id: 't4', planned: '2099-01-01', plate: null, truck: null }),
    ]
    const first = job({ kind: 'TRKR', trips })
    db({
      ...{ 'rpc.fn_provider_fleet': { trucks, drivers, kinds: [] }, 'rpc.fn_provider_trip_save': first },
      'rpc.fn_provider_trip_drop': first,
    })
    const page = await partOf(JobPage, { first })
    for (const said of ['PAST ITS DAY', 'ON THE ROAD', 'DELIVERED', 'PLANNED', 'Ali'])
      expect(page.text()).toContain(said)
    expect(page.at.querySelector('a[href="tel:+20100000"]')).not.toBeNull()
    await page.press('+ NEW TRIP')
    expect(page.box('TRUCK').textContent).not.toContain('ABC 123')
    expect(page.button('DELETE')).toBeUndefined()
    await page.fill('DAY', '2026-12-31')
    await page.fill('TRUCK', 'v2')
    await page.fill('LOADED', '2026-12-31T08:00')
    await page.press('SAVE')
    expect(sent('fn_provider_trip_save')).toMatchObject({
      ...{ p_job: 'j1', p: { id: '', planned: '2026-12-31', vehicle: 'v2', loaded: '2026-12-31T06:00:00.000Z' } },
    })
    await page.press('EDIT')
    expect(page.box('TRUCK').textContent).toContain('ABC 123')
    await page.press('DELETE')
    expect(sent('fn_provider_trip_drop')).toEqual({ p_trip: 't1' })
    expect(page.button('SAVE')?.disabled).toBe(true)
  })

  it('a trip that is refused stays open with what was typed', async () => {
    db({
      'rpc.fn_provider_fleet': refused('Not now'),
      'rpc.fn_provider_trip_save': refused('This truck is on the road'),
    })
    const page = await partOf(JobPage, { first: job({ kind: 'TRKR' }) })
    expect(page.text()).toContain('No trips yet')
    await page.press('+ NEW TRIP')
    expect(page.text()).toContain('Not now')
    await page.fill('CONTAINER OR GOODS', 'CONT-9')
    await page.press('SAVE')
    expect(page.text()).toContain('This truck is on the road')
    expect(page.box('CONTAINER OR GOODS').value).toBe('CONT-9')
  })

  it('shows its money: agreed prices, costs, invoices and what is left', async () => {
    const cost = { supplier: null, paper: null, on: '2026-12-20', currency: 'EGP' }
    const costs = [
      { ...cost, id: 'c1', description: 'Port fee', amount: 900, rebill: true, invoice: 'INV-1' },
      { ...cost, id: 'c2', description: 'Fuel', amount: 50, rebill: false, invoice: null },
    ]
    const price = { key: 'a', name: 'Clearance', code: null, basis: 'SHIPMENT', price: 700, currency: 'EGP' }
    const prices = [{ ...price, quantity: null, source: 'C-1' }]
    const invoices = [
      { ...row(), here: 100 },
      { ...row({ id: 'i2', no: null, status: 'DRAFT' }), here: 5 },
    ]
    const first = job({ money: true, costs, prices, invoices })
    db({ 'rpc.fn_provider_cost_drop': first, 'rpc.fn_provider_cost_save': first })
    const page = await partOf(JobPage, { first })
    for (const said of ['AGREED PRICES', 'Clearance', 'INV-1', 'Draft', '-850.00 EGP'])
      expect(page.text()).toContain(said)
    await page.press('DELETE')
    expect(sent('fn_provider_cost_drop')).toEqual({ p_cost: 'c2' })
    await page.press('+ NEW COST')
    await page.fill('WHAT IT WAS FOR', 'Weighing')
    await page.fill('AMOUNT', '75')
    // the window has the first SAVE of the page
    await page.press('SAVE')
    expect(sent('fn_provider_cost_save')).toMatchObject({
      ...{ p_job: 'j1', p: { description: 'Weighing', amount: '75', currency: 'EGP', rebill: false } },
    })
    await page.leave()
    const none = await partOf(JobPage, { first: job({ money: true, status: 'CANCELLED' }) })
    expect(none.text()).toContain('No costs yet')
    expect(none.button('+ NEW COST')).toBeUndefined()
  })
})

const line: Line = {
  ...{ id: 1, job: 'j1', job_no: 'TRK-1', ref: 'S-1', shipment: 's1', description: 'Truck', qty: 1, price: 120 },
  ...{ tax: 14, net: 120, cost: null, key: 'a', agreed: 100, paid_out: false },
}
const invoice = (more: Partial<Invoice> = {}): Invoice => ({
  ...{ ...row(), side: 'PROVIDER', note: null, tax_paper: null, due_days: 30, reason: null, sent: null },
  ...{ decided: null, decided_by: null, lines: [line], payments: [], ...more },
})
const paper = (more: Partial<Invoice>) =>
  partOf(InvoicePage, { first: invoice(more), above: ['/provider', 'SERVICE PROVIDER'] })
const billable: Billable[] = [
  {
    ...{ id: 'j1', shipment: 's1', no: 'TRK-1', ref: 'S-1', status: 'DONE', invoiced: 'INV-0' },
    prices: [
      ...[
        {
          key: 'a',
          name: 'Truck',
          code: 'TRGCDV-AX03',
          basis: 'TRUCK',
          price: 100,
          quantity: 2,
          currency: 'EGP',
          source: null,
        },
      ],
    ],
    costs: [],
  },
  { id: 'j2', shipment: 's2', no: 'TRK-2', ref: 'S-2', status: 'DONE', invoiced: null, prices: [], costs: [] },
]

describe('an invoice', () => {
  it('is a draft that is changed, sent or deleted', async () => {
    const draft = invoice({ no: null, status: 'DRAFT', issued: null, due: null })
    const lines = [{ ...line, tax: null, agreed: null, paid_out: true }]
    db({
      ...{ 'rpc.fn_provider_to_invoice': billable, 'rpc.fn_provider_invoice_save': 'i1' },
      ...{ 'rpc.fn_provider_invoice': { ...draft, note: 'Thank you' }, 'rpc.fn_provider_invoice_send': invoice() },
    })
    const page = await paper({ ...draft, lines })
    for (const said of ['DRAFT', 'Not entered', 'Money paid out for the customer']) expect(page.text()).toContain(said)
    await page.press('EDIT')
    await page.type('5', '[aria-label="Tax %"]')
    await page.type('130', '[aria-label=Price]')
    await page.fill('NOTE FOR THE CUSTOMER', 'Thank you')
    await page.press('SAVE THE DRAFT')
    expect(sent('fn_provider_invoice_save')).toMatchObject({
      p: { id: 'i1', customer: 'n', note: 'Thank you', lines: [{ price: '130', tax: '5' }] },
    })
    expect(page.text()).toContain('Thank you')
    await page.press('SEND TO THE CUSTOMER')
    expect(sent('fn_provider_invoice_send')).toEqual({ p_invoice: 'i1' })
    expect(page.text()).toContain('INV-1')
    await page.leave()
    const other = await paper({ status: 'DRAFT' })
    await other.press('DELETE THE DRAFT')
    expect(now.push).toHaveBeenCalledWith('/provider')
  })

  it('that was sent is cancelled with a reason and goes on as a new draft', async () => {
    db({ 'rpc.fn_provider_invoice_cancel': refused('Money was received for this invoice') })
    const page = await paper({ late: true, reason: 'Price is wrong', status: 'DISPUTED' })
    expect(page.text()).toContain('Price is wrong')
    await page.press('CANCEL AND CORRECT')
    await page.type('Wrong price', '[aria-label=Reason]')
    await page.press('CANCEL AND CORRECT')
    expect(now.push).not.toHaveBeenCalled()
    calls.answers['rpc.fn_provider_invoice_cancel'] = 'i9'
    await page.press('CANCEL AND CORRECT')
    expect(now.push).toHaveBeenCalledWith('/provider/invoices/i9')
  })

  it('that was accepted gets payments, which can be taken back', async () => {
    const payments = [{ id: 'm1', on: '2026-12-10', amount: 14, reference: null }]
    const first = {
      status: 'ACCEPTED',
      paid: 14,
      payments,
      decided: '2026-12-05T08:00:00Z',
      decided_by: 'Sara',
    } as const
    db({
      'rpc.fn_provider_payment_save': invoice({ ...first, status: 'PAID' }),
      'rpc.fn_provider_payment_undo': invoice(),
    })
    const page = await paper({ ...first, tax_paper: 'ETA-1', note: 'Thanks', payments: [...payments] })
    expect(page.text()).toContain('Sara')
    expect(page.text()).toContain('ETA-1')
    await page.press('+ MONEY RECEIVED')
    expect(page.box('AMOUNT').value).toBe('100')
    await page.fill('REFERENCE', 'BANK-1')
    await page.press('SAVE')
    expect(sent('fn_provider_payment_save')).toMatchObject({
      p_invoice: 'i1',
      p: { amount: '100', reference: 'BANK-1' },
    })
    await page.press('TAKE BACK')
    await page.type('Not ours', '[aria-label=Reason]')
    await page.press('TAKE BACK')
    expect(sent('fn_provider_payment_undo')).toEqual({ p_payment: 'm1', p_why: 'Not ours' })
  })

  it('is accepted or disputed by the customer', async () => {
    db({ 'rpc.fn_provider_bill_decide': invoice({ side: 'CUSTOMER', status: 'DISPUTED' }) })
    const page = await paper({ side: 'CUSTOMER' })
    expect(page.at.querySelector('a[href="/shipments/s1"]')).not.toBeNull()
    await page.press('DISPUTE')
    await page.type('Too high', '[aria-label=Reason]')
    await page.press('DISPUTE')
    expect(sent('fn_provider_bill_decide')).toEqual({ p_invoice: 'i1', p_yes: false, p_why: 'Too high' })
    expect(page.button('DISPUTE')).toBeUndefined()
    calls.answers['rpc.fn_provider_bill_decide'] = invoice({ side: 'CUSTOMER', status: 'ACCEPTED' })
    await page.press('ACCEPT')
    expect(sent('fn_provider_bill_decide')).toMatchObject({ p_yes: true })
    expect(page.button('ACCEPT')).toBeUndefined()
    expect(page.button('+ MONEY RECEIVED')).toBeUndefined()
  })

  it('is new: the customer first, then one shipment, whose jobs bring their lines', async () => {
    db({
      ...{ 'rpc.fn_provider_to_invoice': billable, 'rpc.fn_provider_invoice_save': 'i5' },
      'rpc.fn_provider_invoice': invoice({ id: 'i5' }),
    })
    const customers = [...'nm'].map(id => ({ id, name: `Customer ${id}` }))
    const page = await partOf(NewInvoice, { customers, customer: 'n', job: 'j1', back: '/provider/trucker' })
    expect(page.at.querySelectorAll('[aria-label=Service]').length).toBe(1)
    expect(page.text()).toContain('200.00 EGP')
    expect(page.box('SHIPMENT').value).toBe('s1')
    expect(page.at.querySelector('option[value=s1]')?.textContent).toBe('S-1 · (INV-0)')
    expect(page.at.querySelector('option[value=j2]')).toBeNull() // the job of another shipment is not offered
    await page.fill('ADD A JOB', 'j1')
    expect(page.text()).toContain('This job is on an invoice already')
    await page.press('+ ADD ITS LINES')
    expect(page.at.querySelectorAll('[aria-label=Service]').length).toBe(2)
    await page.type('150', '[aria-label=Price]')
    expect(page.text()).toContain('Above the agreed price')
    await page.press('DELETE')
    expect(page.at.querySelectorAll('[aria-label=Service]').length).toBe(1)
    await page.press('SAVE THE DRAFT')
    expect(sent('fn_provider_invoice_save')).toMatchObject({ p: { shipment: 's1', lines: [{ job: 'j1' }] } })
    expect(now.push).toHaveBeenCalledWith('/provider/invoices/i5')
    await page.fill('SHIPMENT', 's2') // another shipment: the lines of the first one go
    await page.press('SAVE THE DRAFT')
    expect(sent('fn_provider_invoice_save')).toMatchObject({ p: { shipment: 's2', lines: [{ job: 'j2' }] } })
    await page.fill('SHIPMENT', 's1') // it is invoiced already: nothing comes by itself
    expect(page.text()).toContain('No lines yet')
    await page.press('CANCEL')
    expect(now.push).toHaveBeenCalledWith('/provider/trucker')
    await page.fill('CUSTOMER', 'm')
    expect(page.box('SHIPMENT').value).toBe('')
    expect(page.button('SAVE THE DRAFT')?.disabled).toBe(true)
  })

  it('that cannot be saved stays as it was typed; jobs that cannot be read say why', async () => {
    db({ 'rpc.fn_provider_to_invoice': [billable[1]], 'rpc.fn_provider_invoice_save': refused('Enter a line') })
    const one = { customers: [{ id: 'n', name: 'Nile' }], back: '/provider' }
    const page = await partOf(NewInvoice, one)
    await page.fill('INVOICE NUMBER', 'A-1')
    await page.press('SAVE THE DRAFT')
    expect(page.text()).toContain('Enter a line')
    expect(page.box('INVOICE NUMBER').value).toBe('A-1')
    await page.leave()
    db({ 'rpc.fn_provider_to_invoice': refused('Not allowed') })
    expect((await partOf(NewInvoice, one)).text()).toContain('Not allowed')
    expect((await partOf(NewInvoice, { ...one, customers: [] })).text()).not.toContain('INVOICE NUMBER')
  })
})

it('the customer has the invoices to decide, to pay, and all', async () => {
  const rows = [
    row(),
    row({ id: 'i2', no: 'INV-2', status: 'ACCEPTED', late: true }),
    row({ no: 'INV-3', status: 'PAID' }),
  ]
  const page = await partOf(BillsClient, { rows, organization: 'Nile' })
  expect(page.text()).toContain('Delta Road')
  expect(page.text()).not.toContain('INV-2')
  await page.press('TO PAY')
  expect(page.at.querySelector('a[href="/provider-invoices/i2"]')).not.toBeNull()
  await page.press('ALL')
  expect(page.text()).toContain('INV-3')
})

describe('the card SERVICE PROVIDERS of a shipment', () => {
  const work: Work = {
    ...{ module: 'FIN', may: true, main: true, jobs: [] },
    choices: [{ id: 'b1', name: 'Lighthouse', slot: 'CLEARANCE' }],
  }
  const given = { reason: null, asked: null, steps: [], trips: [] }
  const card = async (of: Work) => {
    const page = await partOf(WorkCard, { shipmentId: 's1', work: of })
    await page.unfold()
    return page
  }

  it('gives the clearance to a broker and takes it back', async () => {
    const asked = {
      ...given,
      id: 'j1',
      slot: 'CLEARANCE',
      kind: 'BRKR',
      status: 'NEW',
      provider: 'Lighthouse',
    } as const
    db({ 'rpc.fn_shipment_work_give': { ...work, jobs: [asked] } })
    const page = await card(work)
    expect(page.text()).toContain('has the category trucker yet')
    expect(page.button('GIVE THE WORK')?.disabled).toBe(true)
    await page.fill('SERVICE PROVIDER', 'b1')
    await page.fill('MESSAGE', 'Before noon')
    await page.press('GIVE THE WORK')
    expect(sent('fn_shipment_work_give')).toEqual({
      ...{ p_shipment: 's1', p_slot: 'CLEARANCE', p_provider: 'b1', p_note: 'Before noon' },
    })
    expect(page.text()).toContain('ASKED, NO ANSWER YET')
    calls.answers['rpc.fn_shipment_work_give'] = { ...work, choices: [] }
    await page.press('TAKE BACK')
    expect(sent('fn_shipment_work_give')).toMatchObject({ p_provider: null })
    expect(page.text()).toContain('has the category customs broker yet')
  })

  it('shows how far each one is; who may not give work only reads', async () => {
    const loaded = '2026-01-05T06:00:00Z'
    const trips = [trip(), trip({ id: 't2', loaded }), trip({ id: 't3', loaded, delivered: loaded })]
    const page = await card({
      ...{ ...work, may: false },
      jobs: [
        {
          ...given,
          id: 'a',
          slot: 'MAIN',
          kind: 'FFWD',
          status: 'REFUSED',
          provider: 'Sea House',
          reason: 'Full ship',
        },
        { ...given, id: 'b', slot: 'TRUCKING', kind: 'TRKR', status: 'OPEN', provider: 'Delta Road', trips },
        { ...given, id: 'c', slot: 'CLEARANCE', kind: 'BRKR', status: 'DONE', provider: 'Lighthouse', steps: [filed] },
      ],
    })
    for (const said of ['Full ship', 'Trip planned', 'Trip on the road', 'Trip delivered', 'DEC-1', 'Green lane'])
      expect(page.text()).toContain(said)
    expect(page.button('TAKE BACK')).toBeUndefined()
    expect(page.button('GIVE THE WORK')).toBeUndefined()
  })
})

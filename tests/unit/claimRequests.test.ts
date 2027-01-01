// @vitest-environment jsdom
// CLAIM REQUEST (docs/adr/0108): what a service provider paid for its customer, with the receipt, claimed back and decided line by line.
import { beforeEach, expect, it, vi } from 'vitest'
import { BillsClient } from '@/features/providers/components/BillsClient'
import { ClaimPage } from '@/features/providers/components/ClaimPage'
import { JobPage } from '@/features/providers/components/JobPage'
import { NewInvoice } from '@/features/providers/components/NewInvoice'
import { ProviderPortal } from '@/features/providers/components/ProviderPortal'
import WorkCard from '@/features/providers/components/WorkCard'
import type { Billable, Invoice, Line } from '@/features/providers/lib/invoice'
import type { Cost, InvoiceRow, Job, Work } from '@/features/providers/lib/provider'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: null as unknown, push: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: now.push }),
  usePathname: () => '/provider/broker',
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
/** Ticks or unticks the line of this name */
const tickLine = async (at: Element, name: string) => {
  const { act } = await import('react')
  await act(async () => at.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!.click())
}
/** Chooses a file in the open window */
const choose = (at: Element, name: string) => {
  const box = at.querySelector<HTMLInputElement>('input[type=file]')!
  Object.defineProperty(box, 'files', { value: [new File(['x'], name, { type: 'application/pdf' })] })
  return import('react').then(({ act }) =>
    act(async () => void box.dispatchEvent(new Event('change', { bubbles: true }))),
  )
}

const cost = (more: Partial<Cost> = {}): Cost => ({
  ...{ id: 'c1', description: 'Nafeza fees', supplier: 'Customs', paper: 'R-1', on: '2026-12-20', amount: 600 },
  ...{ currency: 'EGP', rebill: true, invoice: null, node: 'POD', file: 'r.pdf', path: 'b/receipts/j1/r.pdf' },
  ...{ expected: 570, ...more },
})
const fee = { item: 'NFZ', name: 'Nafeza fees', names: null, node: 'POD', party: 'Customs', no: 'T-1' }
const tariffs = [
  { ...fee, expected: 570, currency: 'EGP', paid: 600 },
  { ...fee, item: 'PRT', name: 'Port fees', expected: null, currency: null, paid: null },
]
const job = (more: Partial<Job> = {}): Job => ({
  ...{ id: 'j1', no: 'CLR-1', kind: 'BRKR', status: 'OPEN', reason: null, asked: null, own_ref: null, own_note: null },
  ...{ responsible: null, given: '2026-12-01T08:00:00Z', customer: 'Nile', customer_id: 'n', money: true },
  ...{ ready: false, people: [], steps: [], trips: [], ref: 'S-1', module: 'FIN', mot: 'OFCL', route: null },
  ...{ booking: null, goods: [], folder: 'b', costs: [], tariffs, prices: [], invoices: [], ...more },
})
const row = (more: Partial<InvoiceRow> = {}): InvoiceRow => ({
  ...{ id: 'k1', kind: 'CLAIM', no: 'CLM-1', status: 'SENT', provider: 'Lighthouse', customer: 'Nile' },
  ...{ customer_id: 'n', issued: '2026-12-21', due: '2027-01-20', late: false, currency: 'EGP', net: 1500, tax: 0 },
  ...{
    shipment: 's1',
    ref: 'S-1',
    total: 1500,
    paid: 0,
    jobs: [{ id: 'j1', kind: 'BRKR', no: 'CLR-1', ref: 'S-1' }],
    ...more,
  },
})
const line = (more: Partial<Line> = {}): Line => ({
  ...{ id: 1, job: 'j1', job_no: 'CLR-1', ref: 'S-1', shipment: 's1', description: 'Nafeza fees', qty: 1, price: 600 },
  ...{ tax: 0, net: 600, cost: 'c1', key: null, agreed: null, paid_out: true, node: 'POD', party: 'Customs' },
  ...{ receipt: 'R-1', on: '2026-12-20', file: 'r.pdf', path: 'b/receipts/j1/r.pdf', expected: 570, charge: true },
  ...more,
})
const duty = line({ id: 2, description: 'Duty', net: 900, price: 900, cost: 'c2', expected: null, charge: false })
const claim = (more: Partial<Invoice> = {}): Invoice => ({
  ...{ ...row(), side: 'CUSTOMER', note: null, tax_paper: null, due_days: 30, reason: null, sent: null },
  ...{ decided: null, decided_by: null, lines: [line(), duty], payments: [], ...more },
})
const paper = (more: Partial<Invoice>) =>
  partOf(ClaimPage, { first: claim(more), above: ['/claim-requests', 'CLAIM REQUESTS'] })

it('a job lists the tariff charges to pay, and what was paid is saved with its receipt', async () => {
  const saved = job({ costs: [cost()] })
  db({ 'rpc.fn_provider_cost_save': saved, 'storage.upload': {} })
  const page = await partOf(JobPage, { first: job() })
  for (const said of ['TARIFF CHARGES TO PAY FOR THE CUSTOMER', '570.00 EGP', 'Not known yet', 'PORT OF DISCHARGE'])
    expect(page.text()).toContain(said)
  await page.press('+ PAID')
  expect(page.box('AMOUNT').value).toBe('570')
  await page.fill('AMOUNT', '600')
  expect(page.text()).toContain('Above the tariff')
  await page.fill('NUMBER OF THE RECEIPT', 'R-1')
  await choose(page.at, 'my receipt.pdf')
  await page.press('SAVE')
  const { p } = sent('fn_provider_cost_save') as { p: Record<string, unknown> }
  expect(p).toMatchObject({ item: 'NFZ', amount: '600', rebill: true, node: 'POD', file: 'my receipt.pdf' })
  expect(p.path).toMatch(/^b\/receipts\/j1\/\d+-my_receipt\.pdf$/)
  expect(page.text()).toContain('r.pdf')
  expect(page.at.querySelector('a[href="/provider/claim-requests/new?customer=n&job=j1"]')).not.toBeNull()
})

it('another charge for the customer needs its place on the journey; an own cost does not', async () => {
  db({ 'rpc.fn_provider_cost_save': refused('Choose where on the journey it was paid') })
  const page = await partOf(JobPage, { first: job({ tariffs: [] }) })
  expect(page.text()).not.toContain('TARIFF CHARGES TO PAY')
  await page.press('+ NEW COST')
  expect(() => page.box('PAID AT')).toThrow()
  await page.press('Paid for the customer')
  await page.fill('PAID AT', 'POL')
  await page.press('SAVE')
  expect(sent('fn_provider_cost_save')).toMatchObject({ p: { rebill: true, node: 'POL', item: '' } })
  expect(page.text()).toContain('Choose where on the journey it was paid')
})

it('a receipt is added later, and opened by a link; an upload that fails says why', async () => {
  const late = cost({ path: null, file: null, paper: null, invoice: 'DRAFT' })
  const claimed = cost({ id: 'c3', invoice: 'CLM-1' })
  const first = job({ costs: [late, claimed], tariffs: [] })
  db({ 'rpc.fn_provider_receipt_save': first, 'storage.upload': refused('The file is too large') })
  const page = await partOf(JobPage, { first })
  await page.press('+ RECEIPT')
  await page.fill('NUMBER OF THE RECEIPT', 'R-2')
  await choose(page.at, 'r.pdf')
  await page.press('SAVE')
  expect(page.text()).toContain('The file is too large')
  expect(sent('fn_provider_receipt_save')).toBeUndefined()
  calls.answers['storage.upload'] = {}
  await page.press('SAVE')
  expect(sent('fn_provider_receipt_save')).toMatchObject({ p_cost: 'c1', p: { paper: 'R-2', file: 'r.pdf' } })
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  calls.answers['storage.createSignedUrl'] = { signedUrl: 'https://files.example/r' }
  await page.press('r.pdf')
  expect(open).toHaveBeenCalledWith('https://files.example/r', '_blank', 'noopener')
  calls.answers['storage.createSignedUrl'] = refused('No such file')
  await page.press('r.pdf')
  expect(page.text()).toContain('No such file')
})

const jobs: Billable[] = [
  {
    ...{ id: 'j1', shipment: 's1', no: 'CLR-1', ref: 'S-1', status: 'DONE', invoiced: null },
    prices: [],
    costs: [cost()],
  },
  {
    ...{ id: 'j2', shipment: 's2', no: 'CLR-2', ref: 'S-2', status: 'DONE', invoiced: null, prices: [] },
    costs: [cost({ id: 'c2', description: 'Duty', amount: 900, path: null }), cost({ id: 'c4', currency: 'USD' })],
  },
]
const customers = [{ id: 'n', name: 'Nile' }]
it('a new claim request is for one shipment and starts with all that was paid for it; lines are ticked, never typed', async () => {
  db({ 'rpc.fn_provider_to_invoice': jobs, 'rpc.fn_provider_invoice_save': 'k9', 'rpc.fn_provider_invoice': claim() })
  const page = await partOf(NewInvoice, { customers, customer: 'n', job: 'j1', back: '/provider', kind: 'CLAIM' })
  expect(page.text()).toContain('NEW CLAIM REQUEST')
  expect(page.box('SHIPMENT').value).toBe('s1')
  expect(page.text()).not.toContain('Duty') // it was paid for another shipment
  await tickLine(page.at, 'Nafeza fees')
  expect(page.button('SAVE THE DRAFT')?.disabled).toBe(true)
  await page.fill('SHIPMENT', 's2')
  expect(page.text()).toContain('Receipt is missing')
  expect(page.text()).toContain('900.00 EGP')
  expect(page.text()).not.toContain('Nafeza fees')
  await page.fill('NOTE FOR THE CUSTOMER', 'For December')
  await page.press('SAVE THE DRAFT')
  expect(sent('fn_provider_invoice_save')).toEqual({
    p: {
      ...{
        id: '',
        customer: 'n',
        shipment: 's2',
        currency: 'EGP',
        due_days: '30',
        note: 'For December',
        kind: 'CLAIM',
      },
      lines: [{ job: 'j2', cost: 'c2', description: 'Duty', qty: '1', price: '900' }],
    },
  })
  expect(now.push).toHaveBeenCalledWith('/provider/claim-requests/k1')
  await page.press('CANCEL')
  expect(now.push).toHaveBeenCalledWith('/provider')
})

it('without money to claim there is nothing to save, and a refused draft stays open', async () => {
  db({ 'rpc.fn_provider_to_invoice': [] })
  const none = await partOf(NewInvoice, { customers, back: '/provider', kind: 'CLAIM' })
  expect(none.text()).toContain('Nothing to claim yet')
  expect(none.button('SAVE THE DRAFT')?.disabled).toBe(true)
  await none.leave()
  db({ 'rpc.fn_provider_to_invoice': jobs, 'rpc.fn_provider_invoice_save': refused('This money is claimed already') })
  const page = await partOf(NewInvoice, { customers, back: '/provider', kind: 'CLAIM' })
  expect(page.text()).toContain('Choose the shipment')
  await page.fill('SHIPMENT', 's1')
  await page.press('SAVE THE DRAFT')
  expect(page.text()).toContain('This money is claimed already')
})

it('a draft is changed and sent by the service provider', async () => {
  const draft = { side: 'PROVIDER', status: 'DRAFT', no: null, due: null, issued: null } as const
  const both = { ...jobs[0], costs: [cost(), cost({ id: 'c2', description: 'Duty', amount: 900 })] }
  db({
    ...{ 'rpc.fn_provider_to_invoice': [both], 'rpc.fn_provider_invoice_save': 'k1' },
    ...{ 'rpc.fn_provider_invoice': claim(draft), 'rpc.fn_provider_invoice_send': claim({ side: 'PROVIDER' }) },
    'rpc.fn_provider_invoice_cancel': 'k2',
  })
  const page = await paper({ ...draft, note: 'Hello' })
  await page.press('EDIT')
  await page.press('CANCEL')
  await page.press('EDIT')
  await page.press('SAVE THE DRAFT')
  expect(sent('fn_provider_invoice_save')).toMatchObject({ p: { id: 'k1', lines: [{ cost: 'c1' }, { cost: 'c2' }] } })
  await page.press('SEND TO THE CUSTOMER')
  expect(page.text()).toContain('Claim request sent')
  expect(page.at.querySelector('a[href="/provider/jobs/j1"]')).not.toBeNull()
  await page.press('CANCEL AND CORRECT')
  await page.type('Wrong receipt', '[aria-label=Reason]')
  await page.press('CANCEL AND CORRECT')
  expect(now.push).toHaveBeenCalledWith('/provider/claim-requests/k2')
})

it('the customer refuses a line with its reason and accepts the others', async () => {
  const done = claim({
    ...{ status: 'ACCEPTED', total: 600, decided: '2026-12-22T08:00:00Z', decided_by: 'Mona' },
    lines: [line({ landed: true }), { ...duty, refused: 'We paid it' }],
  })
  db({ 'rpc.fn_claim_decide': done })
  const page = await paper({})
  for (const said of ['Above the tariff', 'No tariff to compare', '1,500.00 EGP']) expect(page.text()).toContain(said)
  expect(page.button('ACCEPT ALL')?.disabled).toBe(false)
  const ticks = () => [...page.at.querySelectorAll<HTMLInputElement>('input[type=checkbox]')]
  const { act } = await import('react')
  const tick = (n: number) => act(async () => ticks()[n].click())
  await tick(0)
  await tick(1)
  expect(page.button('REFUSE ALL')?.disabled).toBe(true)
  await tick(0)
  await page.type('We paid it', '[aria-label=Reason]')
  await page.press('ACCEPT THE OTHER LINES')
  expect(sent('fn_claim_decide')).toEqual({ p_claim: 'k1', p_refused: { 2: 'We paid it' } })
  for (const said of ['We paid it', 'In the landed cost', 'Mona']) expect(page.text()).toContain(said)
  expect(page.button('ACCEPT ALL')).toBeUndefined()
})

it('an accepted line says whether it is in the landed cost; a refused claim request is called refused', async () => {
  const lines = [line(), line({ id: 3, landed_why: 'This period is closed' }), duty]
  const page = await paper({ status: 'ACCEPTED', lines })
  expect(page.text()).toContain('Goes into the landed cost when the goods are there')
  expect(page.text()).toContain('This period is closed')
  await page.leave()
  const no = await paper({ status: 'DISPUTED', reason: 'Not ours', late: true })
  expect(no.text()).toContain('REFUSED')
  expect(no.text()).toContain('Not ours')
  expect(no.text()).not.toContain('DISPUTED')
})

it('claim requests and invoices stand in lists of their own', async () => {
  const rows = [
    row(),
    row({ id: 'i1', kind: 'INVOICE', no: 'INV-1' }),
    row({ id: 'k2', no: 'CLM-2', status: 'DISPUTED' }),
  ]
  const page = await partOf(BillsClient, { rows, organization: 'Nile', kind: 'CLAIM' })
  expect(page.at.querySelector('a[href="/claim-requests/k1"]')).not.toBeNull()
  expect(page.text()).not.toContain('INV-1')
  expect(page.text()).not.toContain('CLM-2') // it was decided
  await page.leave()
  const portal = await partOf(ProviderPortal, {
    ...{ kind: 'BRKR', home: { money: true, jobs: [], invoices: rows }, organization: 'Lighthouse' },
  })
  await portal.press('CLAIM REQUESTS')
  expect(portal.at.querySelector('a[href="/provider/claim-requests/k1"]')).not.toBeNull()
  expect(portal.text()).not.toContain('INV-1')
  await portal.press('INVOICES')
  expect(portal.text()).not.toContain('CLM-1')
})

it('the shipment says who pays each tariff charge, and Logistics can choose another one', async () => {
  const broker: Work['jobs'][number] = {
    ...{ id: 'j1', slot: 'CLEARANCE', kind: 'BRKR', status: 'OPEN', provider: 'Lighthouse' },
    ...{ reason: null, asked: null, steps: [], trips: [] },
  }
  const pays = { ...fee, expected: 570, currency: 'EGP', chosen: null }
  const work: Work = {
    ...{ module: 'FIN', may: false, main: true, jobs: [broker], choices: [], may_pay: true },
    tariffs: [
      { ...pays, slot: 'CLEARANCE' },
      { ...pays, item: 'ILAC', name: 'Laboratory', expected: null, slot: 'SUPPLIER' },
    ],
  }
  db({ 'rpc.fn_shipment_tariff_payer': { ...work, may_pay: false } })
  const page = await partOf(WorkCard, { shipmentId: 's1', work })
  await page.unfold()
  expect(page.text()).toContain('WHO PAYS THE TARIFF CHARGES')
  await page.type('OWN', '[aria-label="PAID BY"]')
  expect(sent('fn_shipment_tariff_payer')).toEqual({ p_shipment: 's1', p_item: 'NFZ', p_slot: 'OWN' })
  expect(page.at.querySelector('[aria-label="PAID BY"]')).toBeNull()
  expect(page.text()).toContain('SUPPLIER')
})

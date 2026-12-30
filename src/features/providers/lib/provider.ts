// What the portals of the logistics service providers show (docs/adr/0079)
import { C } from '@/shared/ui/kit'

export type Kind = 'FFWD' | 'TRKR' | 'BRKR'
export const PORTALS: Record<Kind, { path: string; title: string; sub: string }> = {
  FFWD: {
    path: '/provider/forwarder',
    title: 'FREIGHT FORWARDER',
    sub: 'The transports that your customers gave you, from the booking to the invoice',
  },
  TRKR: {
    path: '/provider/trucker',
    title: 'MAINLAND TRUCKER',
    sub: 'Your trucking jobs, trips, trucks and drivers, and the invoices to your customers',
  },
  BRKR: {
    path: '/provider/broker',
    title: 'CUSTOMS BROKER',
    sub: 'The customs clearances that your customers gave you, and the invoices for them',
  },
}

type Status = 'NEW' | 'OPEN' | 'DONE' | 'REFUSED' | 'CANCELLED'
export const STATUS: Record<Status, [word: string, color: string]> = {
  NEW: ['WAITS FOR YOUR ANSWER', C.orange],
  OPEN: ['IN WORK', C.blue],
  DONE: ['FINISHED', C.green],
  REFUSED: ['REFUSED', C.red],
  CANCELLED: ['TAKEN BACK', C.faint],
}

export const STEPS: Record<string, string> = {
  ARRIVAL_NOTICE: 'Arrival notice sent',
  DELIVERY_ORDER: 'Delivery order handed over',
  BILL_SENT: 'Transport document sent to the customer',
  DELIVERED: 'Goods delivered',
  PAPERS_RECEIVED: 'Papers received from the customer',
  FILED: 'Declaration filed',
  INSPECTED: 'Goods inspected',
  DUTY_PAID: 'Customs duty paid',
  RELEASED: 'Goods released by customs',
}
export const PAPER: Record<string, string> = {
  BILL_SENT: 'NUMBER OF THE DOCUMENT',
  FILED: 'NUMBER OF THE DECLARATION',
  DUTY_PAID: 'NUMBER OF THE RECEIPT',
}
const POINTS: Record<string, string> = {
  OFC: 'From the facility',
  POL: 'Port of loading',
  POD: 'Port of discharge',
  DFC: 'To the facility',
}

export type Step = {
  code: string
  needed: boolean
  paper: boolean
  id: number | null
  on: string | null
  reference: string | null
  note: string | null
  by: string | null
}
export type Trip = {
  id: string
  vehicle: string | null
  plate: string | null
  truck: string | null
  driver: string | null
  driver_name: string | null
  phone: string | null
  unit: string | null
  planned: string
  loaded: string | null
  delivered: string | null
  waybill: string | null
  receiver: string | null
  note?: string | null
}
type Point = { point: string; place: string | null }
export type JobRow = {
  id: string
  no: string
  status: Status
  ref: string
  module: string
  mot: string | null
  customer: string
  customer_id: string
  route: Point[] | null
  equipment: string | null
  given: string
  etd: string | null
  eta: string | null
  own_ref: string | null
  responsible: string | null
  steps: Step[] | null
  trips: number
  delivered: number
  next_trip: string | null
  ready: boolean
  invoiced: boolean | null
  /** The shipment whose booking details the customer waits for */
  booking: string | null
}
export type InvoiceStatus = 'DRAFT' | 'SENT' | 'ACCEPTED' | 'DISPUTED' | 'CANCELLED' | 'PAID'
export const INVOICE_STATUS: Record<InvoiceStatus, [word: string, color: string]> = {
  DRAFT: ['DRAFT', C.faint],
  SENT: ['SENT', C.blue],
  ACCEPTED: ['ACCEPTED', C.purple],
  DISPUTED: ['DISPUTED', C.red],
  CANCELLED: ['CANCELLED', C.faint],
  PAID: ['PAID', C.green],
}
export type InvoiceRow = {
  id: string
  no: string | null
  status: InvoiceStatus
  provider: string
  customer: string
  customer_id: string
  issued: string | null
  due: string | null
  late: boolean
  currency: string
  net: number
  tax: number
  total: number
  paid: number
  jobs: { id: string; kind: Kind; no: string; ref: string }[]
}
export type Home = { money: boolean; jobs: JobRow[]; invoices: InvoiceRow[] | null }

export type Cost = {
  id: string
  description: string
  supplier: string | null
  paper: string | null
  on: string
  amount: number
  currency: string
  rebill: boolean
  invoice: string | null
}
export type Price = {
  key: string
  name: string
  code: string | null
  basis: string
  price: number
  quantity: number | null
  currency: string
  source: string | null
}
export type Job = {
  id: string
  no: string
  kind: Kind
  status: Status
  reason: string | null
  asked: string | null
  own_ref: string | null
  own_note: string | null
  responsible: string | null
  given: string
  customer: string
  customer_id: string
  money: boolean
  ready: boolean
  people: { id: string; name: string }[]
  steps: Step[]
  trips: Trip[]
  ref: string
  module: string
  mot: string | null
  route: Point[] | null
  equipment?: string | null
  dates?: Partial<
    Record<'vessel' | 'voyage' | 'carrier' | 'docs' | 'gate' | 'etd' | 'eta' | 'confirmation', string | null>
  >
  /** The shipment whose booking this provider answers */
  booking: string | null
  /** The customer asked for the booking details and has no answer yet */
  to_book?: boolean
  cargo?: { kg: number | null; m3: number | null; packages: number | null } | null
  acids?: { name: string | null; no: string | null }[] | null
  ucrd?: string | null
  goods: { name: string; qty: number; uom: string | null }[]
  costs?: Cost[]
  prices?: Price[]
  invoices?: (InvoiceRow & { here: number })[]
}

export type Truck = {
  id: string
  plate: string
  truck: string | null
  kg: number | null
  until: string | null
  active: boolean
  note: string | null
  on_road: boolean
}
export type Driver = {
  id: string
  name: string
  phone: string | null
  licence: string | null
  until: string | null
  active: boolean
  on_road: boolean
}
export type Fleet = { trucks: Truck[]; drivers: Driver[]; kinds: string[] }

export type Work = {
  module: string
  may: boolean
  main: boolean
  jobs: {
    id: string
    slot: 'MAIN' | 'TRUCKING' | 'CLEARANCE'
    kind: Kind
    status: Status
    provider: string
    reason: string | null
    asked: string | null
    steps: Step[]
    trips: Trip[]
  }[]
  choices: { id: string; name: string; slot: string }[]
}

export const day = (at: string | null | undefined) => at?.slice(0, 10) ?? ''
export const money = (n: number, currency: string) =>
  `${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
/** Which points of the route a job goes between: a trucker drives between port and facility, the others between the ports */
const ENDS: Record<string, [from: string[], to: string[]]> = {
  TRKR_FIN: [['POD', 'OFC'], ['DFC']],
  TRKR_FOU: [['OFC'], ['POL', 'DFC']],
  HOME: [
    ['OFC', 'POL'],
    ['DFC', 'POD'],
  ],
  PORTS: [
    ['POL', 'OFC'],
    ['POD', 'DFC'],
  ],
}
export const wayOf = (j: Pick<JobRow, 'route' | 'module'>, kind: Kind): string[] => {
  const ends = ENDS[`${kind}_${j.module}`] ?? ENDS[['LIN', 'LOU'].includes(j.module) ? 'HOME' : 'PORTS']
  return ends.map(points => points.map(p => j.route?.find(x => x.point === p)?.place).find(Boolean) ?? '—')
}
/** What is to be done next on a job that is in work; nothing when all is done */
const nextStep = (steps: Step[] | null) => steps?.find(s => s.needed && !s.on)?.code ?? null

/** How the jobs and the money of a portal stand */
export function summary(home: Home, today: string) {
  const invoices = home.invoices ?? []
  const open: Record<string, number> = {}
  for (const i of invoices)
    if (['SENT', 'ACCEPTED', 'DISPUTED'].includes(i.status))
      open[i.currency] = (open[i.currency] ?? 0) + i.total - i.paid
  return {
    waiting: home.jobs.filter(j => j.status === 'NEW').length,
    open: home.jobs.filter(j => j.status === 'OPEN').length,
    toBook: home.jobs.filter(j => j.booking).length,
    ready: home.jobs.filter(j => j.ready).length,
    late: home.jobs.filter(j => j.status === 'OPEN' && !!j.next_trip && j.next_trip < today).length,
    toInvoice: home.jobs.filter(j => j.status === 'DONE' && j.invoiced === false).length,
    lateInvoices: invoices.filter(i => i.late).length,
    owed: Object.entries(open).map(([currency, n]) => money(n, currency)),
  }
}

const SENT = ['SENT', 'ACCEPTED', 'DISPUTED', 'PAID']
const addTo = (sums: Record<string, number>, currency: string, n: number) => {
  if (n > 0) sums[currency] = (sums[currency] ?? 0) + n
}
const said = (sums: Record<string, number>) => Object.entries(sums).map(([currency, n]) => money(n, currency))
type Customer = { id: string; name: string; open: number; done: number; owed: string[]; paid: string[] }
/** The customers of a portal, by name, with their jobs and what they still owe */
export function customersOf(home: Home): Customer[] {
  const all = new Map<string, Customer & { sums: Record<'owed' | 'paid', Record<string, number>> }>()
  const of = (id: string, name: string) => {
    if (!all.has(id)) all.set(id, { id, name, open: 0, done: 0, owed: [], paid: [], sums: { owed: {}, paid: {} } })
    return all.get(id)!
  }
  for (const j of home.jobs) {
    const c = of(j.customer_id, j.customer)
    if (j.status === 'NEW' || j.status === 'OPEN') c.open += 1
    if (j.status === 'DONE') c.done += 1
  }
  for (const i of (home.invoices ?? []).filter(x => SENT.includes(x.status))) {
    const { sums } = of(i.customer_id, i.customer)
    addTo(sums.paid, i.currency, i.paid)
    addTo(sums.owed, i.currency, i.total - i.paid)
  }
  return [...all.values()]
    .map(({ sums, ...c }) => ({ ...c, owed: said(sums.owed), paid: said(sums.paid) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** A moment of the box (local time of the reader) for the database, and back */
export const toMoment = (box: string) => (box ? new Date(box).toISOString() : '')
export const toBox = (at: string | null) => {
  if (!at) return ''
  const d = new Date(at)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

const DOES: [name: string, of: (j: Job) => string | number | null | undefined | false][] = [
  ['Equipment', j => j.equipment],
  ['Weight (kg)', j => j.cargo?.kg],
  ['Volume (m³)', j => j.cargo?.m3],
  ['Packages', j => j.cargo?.packages],
  ['Carrier', j => j.dates?.carrier],
  ['Vessel or flight', j => [j.dates?.vessel, j.dates?.voyage].filter(Boolean).join(' ')],
  ['Booking confirmation', j => j.dates?.confirmation],
  ['Departure', j => day(j.dates?.etd)],
  ['Arrival', j => day(j.dates?.eta)],
  [
    'ACID',
    j =>
      (j.acids ?? [])
        .map(a => a.no)
        .filter(Boolean)
        .join(', '),
  ],
  ['UCRD', j => j.ucrd],
]
/** What is known of the shipment of a job; what is not known yet is left out */
export const factsOf = (job: Job): [name: string, value: string][] =>
  [
    ['Mode', [job.module, job.mot].filter(Boolean).join(' · ')] as const,
    ...(job.route ?? []).map(r => [POINTS[r.point] ?? r.point, r.place] as const),
    ...DOES.map(([name, of]) => [name, of(job)] as const),
  ].flatMap(([name, v]) => (v ? [[name, String(v)]] : []))

/** What a job waits for */
export function waitsFor(j: JobRow, kind: Kind): string {
  if (j.status === 'NEW') return 'Accept or refuse it'
  if (j.status === 'DONE' && j.invoiced === false) return 'Write the invoice'
  return j.status === 'OPEN' ? workOf(j, kind) : '—'
}
/** What comes next in an open job: the booking, the steps or trips, its end */
function workOf(j: JobRow, kind: Kind): string {
  if (j.booking) return 'Add the booking details'
  if (j.ready) return 'Finish the job'
  if (kind === 'TRKR') return j.trips ? 'Next trip' : 'Plan the trips'
  return STEPS[nextStep(j.steps) ?? ''] ?? '—'
}

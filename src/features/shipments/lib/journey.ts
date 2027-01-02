// THE JOURNEY, step 4: the booking of a shipment with its service provider (public.fn_shipment_booking, public.fn_my_booking).
import { fromBox, toBox } from '@/shared/lib/when'
import type { Unit } from './units'

type AnswerKey = 'confirmation' | 'loading'
export type DetailKey = 'carrier' | 'vessel' | 'voyage' | 'docs' | 'gate' | 'etd' | 'eta' | 'atd' | 'ata' | AnswerKey
export type Details = Record<DetailKey, string | null>
export type Fields = {
  mode: string
  show: DetailKey[]
  need: DetailKey[]
  /** What only the service provider knows, and what of it is needed */
  answer: AnswerKey[]
  answer_need: AnswerKey[]
  /** The dates with an hour: the cut-offs of a foreign shipment, the arrival at the facility at home */
  hours: DetailKey[]
  home: boolean
  /** Which bill the goods travel with: a bill of lading, an air waybill, or none */
  bill: 'BL' | 'AWB' | null
}
/** A shipper of goods that come in, a consignee of goods that go out */
type Party = { id: string; name: string; loading: string | null }
export type Acid = { party: string | null; name: string | null; no: string | null }
/** Whether this person may say that no ACID is required, and what was said (public.fn_acid_exemption) */
export type AcidExemption = {
  may: boolean
  now: { reason: string; paper: string; on: string; by: string | null } | null
}
export type Bill = {
  id: string
  /** Empty: one bill for the whole shipment */
  party: string | null
  name: string | null
  level: 'MASTER' | 'HOUSE'
  type: string
  originals: number
  copies: number
  draft: { path: string; file: string; at: string; no: number } | null
  /** What the Logistics team said of the draft; empty: it waits */
  approved: boolean | null
  decided: string | null
  note: string | null
}
export type Step = { code: string; on: string | null }
export type Ucrd = {
  no: string | null
  /** The 9 digits of the exporter that stand on the booking request; empty: the profile has none */
  tax?: string | null
  status?: 'REQUESTED' | 'WAITS_APPROVAL' | 'ISSUED' | 'CANCELLED' | null
  status_on?: string | null
  /** The number or the tax number is no longer the one on the request */
  again?: boolean
}
export type Papers = {
  /** The folder in the bucket documents where this reader may put files */
  folder: string
  side: 'SHIPPER' | 'CONSIGNEE'
  parties: Party[]
  /** Empty: the shipment has no ACID number */
  acids: Acid[] | null
  /** One ACID for all shippers (docs/adr/0136): possible, or entered; empty: each shipper has its own */
  acid_shared?: 'MAY' | 'ON' | null
  /** Only for a purchase inside Egypt with a zone on one side */
  acid_exemption?: AcidExemption | null
  /** Goods that leave Egypt have a UCRD number; empty: no other shipment has one */
  ucrd: Ucrd | null
  /** The number the app gives a shipment at home */
  lcn: string | null
  steps: Step[]
  /** One line for each truck or container; none when the goods travel without equipment of their own */
  units?: Unit[]
  /** The gross weight of the shipment */
  cargo_kg?: number | null
  bills: Bill[]
  bill_before: { type: string; originals: number | null } | null
  /** Every step is done and every draft approved */
  finished: boolean
  /** The shipment is not closed */
  running: boolean
}
type Point = { point: string; place: string }
/** The request: `asked` is empty when the service provider fills in the details */
export type Booking = {
  asked: Partial<Details> | null
  note: string | null
  sent: string
  mailed: string | null
  answered: string | null
  remark: string | null
  by_provider: boolean
  changed: boolean
}
type Travel = Papers & {
  load: string | null
  mot: string | null
  /** The master category of the mode, from Master Data (md.mtc) */
  category: { code: string; name: string } | null
  route: Point[]
  fields: Fields
  now: Details
}
export type Journey = Travel & {
  /** Whether Customs authorized an import; empty: it needs no authorization */
  authorized?: 'WAITS' | 'GIVEN' | 'CHANGED' | null
  may: boolean
  /** The goods are still here, so a booking can be asked for */
  open: boolean
  provider: string | null
  booking: Booking | null
}
/** The active trucks and drivers of a service provider (ops.provider_vehicle, ops.provider_driver) */
export type Fleet = {
  trucks: { no: string; code: string | null }[]
  drivers: { name: string; phone: string | null }[]
}
export type MyBooking = Travel & {
  id: string
  ref: string
  from: string
  equipment: string | null
  open: boolean
  booking: Booking
  cargo: Record<'kg' | 'm3' | 'packages', number | null> | null
  goods: { name: string; qty: number | null; uom: string | null }[]
  fleet?: Fleet
}

/** Some dates have an hour (public.fn_shipment_booking says which), every other one is a day. A truck has its loading date in the place of a voyage. */
export const kindOf = (
  fields: Pick<Fields, 'hours' | 'mode'>,
  k: keyof DetailForm,
): 'text' | 'date' | 'datetime-local' => {
  if (k === 'voyage' && fields.mode === 'ROAD') return 'date'
  if (fields.hours.some(h => h === k)) return 'datetime-local'
  return ['docs', 'gate', 'etd', 'eta', 'atd', 'ata', 'loading'].includes(k) ? 'date' : 'text'
}
/** A day is saved as its beginning in world time, so it is the same day everywhere */
export const dayOf = (at: string | null) => at?.slice(0, 10) ?? ''

const NAMES: Record<DetailKey, string> = {
  carrier: 'CARRIER',
  vessel: 'VESSEL',
  voyage: 'VOYAGE',
  docs: 'DOCUMENTS CUT-OFF (DCO)',
  gate: 'GATE IN CUT-OFF (GCO)',
  etd: 'DEPARTURE (ETD)',
  eta: 'ARRIVAL (ETA)',
  atd: 'ACTUAL DEPARTURE (ATD)',
  ata: 'ACTUAL ARRIVAL (ATA)',
  confirmation: 'BOOKING CONFIRMATION NUMBER',
  loading: 'EXPECTED LOADING DATE',
}
const FLIES = { carrier: 'AIR CARRIER', voyage: 'FLIGHT' }
/** What the same detail is called by air, road and rail */
const OTHER: Record<string, Partial<Record<DetailKey, string>>> = {
  AIR: FLIES,
  EXPRESS: FLIES,
  ROAD: { vessel: 'TRUCK NUMBER', voyage: 'TRUCK LOADING DATE' },
  RAIL: { vessel: 'TRAIN' },
}
export const nameOfDetail = (fields: Fields, k: DetailKey) =>
  (k === 'eta' && fields.home && 'ARRIVAL AT THE FACILITY (ETA)') ||
  // a courier at home has no flight
  (fields.show.some(x => x === 'vessel' || x === 'voyage') && OTHER[fields.mode]?.[k]) ||
  NAMES[k]

export type DetailForm = Partial<Record<DetailKey | 'note' | 'remark', string>>
type Of = Pick<Travel, 'fields' | 'now'>
const boxOf = ({ fields, now }: Of, k: DetailKey) =>
  ({ text: now[k] ?? '', date: dayOf(now[k]), 'datetime-local': toBox(now[k]) })[kindOf(fields, k)]
export const formOf = (of: Of, keys: DetailKey[]): DetailForm => Object.fromEntries(keys.map(k => [k, boxOf(of, k)]))

/** What goes to the database: an hour in world time */
export const toSave = (fields: Fields, form: DetailForm) =>
  Object.fromEntries(
    Object.entries(form).map(([k, v]) => [
      k,
      v && kindOf(fields, k as keyof DetailForm) === 'datetime-local' ? fromBox(v) : v.trim(),
    ]),
  )

/** The boxes of the answer: with several shippers or consignees the loading dates have boxes of their own */
export const answerKeys = ({ fields, parties }: Pick<Travel, 'fields' | 'parties'>): AnswerKey[] =>
  fields.answer.filter(k => k !== 'loading' || parties.length < 2)
export const loadingsOf = (parties: Party[]): Record<string, string> =>
  Object.fromEntries(parties.map(p => [p.id, dayOf(p.loading)]))
/** How many boxes of an answer are still empty */
export function lackingAnswer(of: Pick<Travel, 'fields' | 'parties'>, form: DetailForm, days: Record<string, string>) {
  const keys = answerKeys(of).filter(k => of.fields.answer_need.includes(k))
  const several = of.parties.length > 1 && of.fields.answer_need.includes('loading')
  return keys.filter(k => !form[k]?.trim()).length + (several ? of.parties.filter(p => !days[p.id]).length : 0)
}

export const lacking = (fields: Fields, form: DetailForm) => fields.need.filter(k => !form[k]?.trim()).length

export type SaidStep = { said: string; at: string | null }
/** Where the fourth step stands, and since when: a day only for what is done */
export function standOf({ now, booking, finished }: Pick<Journey, 'now' | 'booking' | 'finished'>): SaidStep {
  if (now.ata) return { said: 'The goods arrived', at: now.ata }
  if (now.atd) return { said: 'The goods left', at: now.atd }
  if (finished) return { said: 'Loaded, and the drafts are approved', at: null }
  if (booking?.answered) return { said: 'The booking is confirmed', at: booking.answered }
  return { said: booking ? 'Waits for the service provider' : 'Waits for the Logistics team', at: null }
}

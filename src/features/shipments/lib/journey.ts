// THE JOURNEY, step 4: the booking of a shipment with its service provider (public.fn_shipment_booking, public.fn_my_booking).
type JourneyMode = 'SEA' | 'AIR' | 'LAND' | 'RAIL' | 'EXPRESS'

export const MODES: [JourneyMode, string][] = [
  ['SEA', 'Sea'],
  ['AIR', 'Air'],
  ['LAND', 'Road'],
  ['RAIL', 'Rail'],
  ['EXPRESS', 'Express'],
]

/** How it travels, also when an older form saved it in other words ("Ocean FCL", "Air freight"). */
const SAID: [RegExp, JourneyMode][] = [
  [/express|courier/i, 'EXPRESS'],
  [/rail/i, 'RAIL'],
  [/air|flight/i, 'AIR'],
  [/road|truck|land|ftl|ltl|grp/i, 'LAND'],
]
export const modeOf = (mode: string | null): JourneyMode | '' =>
  mode ? (SAID.find(([words]) => words.test(mode))?.[1] ?? 'SEA') : ''

/** A saved moment as a date-and-time box wants it, in the time of this device. */
export function toBox(at: string | null) {
  const d = at ? new Date(at) : null
  if (!d || isNaN(d.getTime())) return ''
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export type DetailKey = 'carrier' | 'vessel' | 'voyage' | 'docs' | 'gate' | 'etd' | 'eta' | 'atd' | 'ata'
export type Details = Record<DetailKey, string | null>
type Fields = { mode: string; show: DetailKey[]; need: DetailKey[] }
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
type Travel = {
  mode: string | null
  load: string | null
  mot: string | null
  route: Point[]
  fields: Fields
  now: Details
}
export type Journey = Travel & {
  may: boolean
  /** The goods are still here, so a booking can be asked for */
  open: boolean
  provider: string | null
  booking: Booking | null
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
}

/** The cut-offs have a date and an hour, every other date is a day */
export const kindOf = (k: keyof DetailForm): 'text' | 'date' | 'datetime-local' => {
  if (k === 'docs' || k === 'gate') return 'datetime-local'
  return ['etd', 'eta', 'atd', 'ata'].includes(k) ? 'date' : 'text'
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
}
const FLIES = { carrier: 'AIR CARRIER', voyage: 'FLIGHT' }
/** What the same detail is called by air, road and rail */
const OTHER: Record<string, Partial<Record<DetailKey, string>>> = {
  AIR: FLIES,
  EXPRESS: FLIES,
  ROAD: { vessel: 'TRUCK' },
  RAIL: { vessel: 'TRAIN' },
}
export const nameOfDetail = (fields: Fields, k: DetailKey) =>
  // a courier at home has no flight
  (fields.show.some(x => x === 'vessel' || x === 'voyage') && OTHER[fields.mode]?.[k]) || NAMES[k]

export type DetailForm = Partial<Record<DetailKey | 'note' | 'remark', string>>
const boxOf = (now: Details, k: DetailKey) =>
  ({ text: now[k] ?? '', date: dayOf(now[k]), 'datetime-local': toBox(now[k]) })[kindOf(k)]
export const formOf = (now: Details, keys: DetailKey[]): DetailForm =>
  Object.fromEntries(keys.map(k => [k, boxOf(now, k)]))

/** What goes to the database: the cut-offs in world time */
export const toSave = (form: DetailForm) =>
  Object.fromEntries(
    Object.entries(form).map(([k, v]) => [
      k,
      v && kindOf(k as keyof DetailForm) === 'datetime-local' ? new Date(v).toISOString() : v.trim(),
    ]),
  )

export const lacking = (fields: Fields, form: DetailForm) => fields.need.filter(k => !form[k]?.trim()).length

/** Where the fourth step stands, and since when: a day only for what is done */
export function standOf({ now, booking }: Pick<Journey, 'now' | 'booking'>): { said: string; at: string | null } {
  if (now.ata) return { said: 'The goods arrived', at: now.ata }
  if (now.atd) return { said: 'The goods left', at: now.atd }
  if (booking?.answered) return { said: 'The booking is confirmed', at: booking.answered }
  return { said: booking ? 'Waits for the service provider' : 'Waits for the Logistics team', at: null }
}

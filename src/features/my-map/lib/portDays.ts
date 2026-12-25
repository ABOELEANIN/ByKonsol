// Days at the port of arrival: the free days of the container count down (demurrage), the days in storage count up.
import { fmtNum, fmtSpan, type Ship } from './mapLib'

const DAY = 86_400_000
/** The countdown asks for attention this many days before the free days end */
const SOON = 3

/** A price per day from a day on, until the next one begins; day 1 is the first day after the arrival */
type Step = { from: number; price: number }
type Price = { day?: number | null; cur?: string | null; steps?: Step[]; units?: number | null; src?: string }

export type Port = {
  /** arrived; nothing counts before that */
  at: string | null
  /** the goods left the port */
  out: string | null
  /** the empty containers were returned */
  back: string | null
  free?: number | null
  day?: number | null
  cur?: string | null
  store_free?: number | null
  store_day?: number | null
  store_cur?: string | null
  /** prices of the contract, how many times they count, and its name */
  steps?: Step[]
  units?: number | null
  src?: string
  store_steps?: Step[]
  store_units?: number | null
  store_src?: string
  /** the containers that have dates of their own, added up; the return of one never ends the days of another */
  boxes?: { over: number | null; running: boolean; cost: number | null; cur: string | null }
}
/** `cost` is null when nobody entered a price: then only days are shown */
type Cost = { cost: number | null; currency: string; source: string }
export type Demurrage = Cost & { free: number | null; left: number; over: number; running: boolean }
export type Storage = Cost & { days: number; free: number | null; over: number; running: boolean }

const time = (at?: string | null) => (at ? Date.parse(at) : NaN)
/** A day that has begun counts as a day */
const begun = (ms: number) => Math.max(0, Math.ceil(ms / DAY))
/** The days after the free ones, each at the price of its period; null when a price or the number of containers is missing */
function contractCost(free: number, over: number, { steps = [], units }: Price) {
  if (!steps.length || !units) return null
  let sum = 0
  for (let day = free + 1; day <= free + over; day++) {
    const step = steps.filter(s => s.from <= day).at(-1)
    if (!step) return null
    sum += step.price
  }
  return sum * units
}
/** A price typed on the shipment wins over its contract */
const costOf = (free: number | null, over: number, p: Price): Cost => ({
  cost: free == null ? null : p.day != null ? over * p.day : contractCost(free, over, p),
  currency: p.cur || '',
  source: p.src || '',
})
/** From the arrival to the end, or to now while it still runs */
function span(p: Port, end: string | null, now: number) {
  const from = time(p.at)
  const to = time(end)
  return isNaN(from) || from > now ? null : { from, to: isNaN(to) ? now : to, running: isNaN(to) }
}

/** Counted per container by the database: the most days over the free ones, and the price of all of them together */
const ofBoxes = (b: NonNullable<Port['boxes']>, free: number | null, left: number): Demurrage => ({
  ...{ free, over: Number(b.over), left: b.over ? -b.over * DAY : left, running: b.running },
  ...{ cost: b.cost, currency: b.cur || '', source: '' },
})

export function demurrageOf(s: Ship, now: number): Demurrage | null {
  const at = s.port && s.mode === 'SEA' ? span(s.port, s.port.back, now) : null
  if (!at || !s.port) return null
  const free = s.port.free ?? null
  const left = free == null ? 0 : at.from + free * DAY - at.to
  const over = free == null ? 0 : begun(-left)
  return s.port.boxes
    ? ofBoxes(s.port.boxes, free, left)
    : { free, left, over, running: at.running, ...costOf(free, over, s.port) }
}

export function storageOf(s: Ship, now: number): Storage | null {
  const at = s.port && s.mode !== 'LAND' ? span(s.port, s.port.out, now) : null
  if (!at || !s.port) return null
  const free = s.port.store_free ?? null
  const days = begun(at.to - at.from)
  const over = free == null ? 0 : Math.max(0, days - free)
  const { store_day: day, store_cur: cur, store_steps: steps, store_units: units, store_src: src } = s.port
  // without the free storage days nobody knows how many days are charged
  return { days, free, over, running: at.running, ...costOf(free, over, { day, cur, steps, units, src }) }
}

/** The free days are over or end within 3 days, and the container is not back yet */
export function freeDaysEnding(s: Ship, now: number) {
  const d = demurrageOf(s, now)
  return !!d && d.running && d.free != null && d.left <= SOON * DAY
}
export const inStorage = (s: Ship, now: number) => !!storageOf(s, now)?.running

const RED = '#EF4444'
const AMBER = '#F59E0B'
const GREEN = '#22C55E'
export const demurrageColor = (d: Demurrage) => (d.over ? RED : d.running && d.left <= SOON * DAY ? AMBER : GREEN)
export const storageColor = (d: Storage) => (d.over ? RED : d.running && d.free === d.days ? AMBER : GREEN)

/** A count in words: the number, and the words that are translated */
export type Count = { color: string; n: string; words: string }
/** Demurrage: time left of the free days, then the days over them */
export function demurrageCount(d: Demurrage): Count {
  const color = demurrageColor(d)
  if (d.free == null) return { color, n: '', words: 'Free days not entered' }
  if (d.over) return { color, n: fmtNum(d.over), words: 'days over the free days' }
  return d.running
    ? { color, n: fmtSpan(d.left), words: 'free days left' }
    : { color, n: '', words: 'Returned in the free days' }
}
export const storageCount = (d: Storage): Count => ({
  ...{ color: storageColor(d), n: fmtNum(d.days), words: d.running ? 'days in storage' : 'days stored' },
})
/** The counts that still run, for the list and for the signs over the cargo in the close-up */
export function runningCounts(s: Ship, now: number): Count[] {
  const d = demurrageOf(s, now)
  const st = storageOf(s, now)
  return [...(d?.running && d.free != null ? [demurrageCount(d)] : []), ...(st?.running ? [storageCount(st)] : [])]
}

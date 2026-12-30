// Days at the port of arrival, of an FCL export at the port of loading: the free days of the container count down (demurrage), the days in storage count up.
import { fmtNum, type Ship } from './mapLib'

const DAY = 86_400_000
/** The countdown asks for attention this many days before the free days end */
const SOON = 3

/** A price per day from a day on, until the next one begins; day 1 is the first day after the arrival */
type Step = { from: number; price: number }
type Price = { day?: number | null; cur?: string | null; steps?: Step[]; units?: number | null; src?: string }

/** One container at the port of arrival (ops.fn_port_containers) */
export type PortBox = {
  no: string | null
  size?: string | null
  at: string | null
  /** the free days end; null when nobody entered them */
  ends: string | null
  back: string | null
  /** days charged after the return, when the container has days of its own */
  over?: number | null
  out: string | null
}

export type Port = {
  /** arrived, or for an export entered the port; nothing counts before that */
  at: string | null
  /** the goods left the port, or for an export were loaded on the vessel */
  out: string | null
  /** the empty containers were returned; for an export the same as `out` */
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
  /** every container that arrived, for its two timers */
  each?: PortBox[]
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

/** Demurrage is a tariff of the carrier for full containers of one shipper and one consignee only */
const hasDemurrage = (s: Ship) => s.mode === 'SEA' && (!s.load || s.load === 'FCL')

export function demurrageOf(s: Ship, now: number): Demurrage | null {
  const at = s.port && hasDemurrage(s) ? span(s.port, s.port.back, now) : null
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

const RED = '#EF4444'
const AMBER = '#F59E0B'
const GREEN = '#22C55E'

/** A timer: `ms` runs while `running`; a stopped one shows `days`, or its words only */
export type Clock = { color: string; ms: number; running: boolean; days: number | null; words: string }
export type BoxClocks = { no: string; size: string; demurrage: Clock | null; stored: Clock }

/** The containers that arrived. Without a list of them the days of the shipment count for each, or for the shipment as a whole */
function boxesOf(s: Ship): PortBox[] {
  const p = s.port
  if (!p) return []
  if (p.each?.length) return p.each
  const at = time(p.at)
  const ends = isNaN(at) || p.free == null ? null : new Date(at + p.free * DAY).toISOString()
  const nos: (string | null)[] = s.mode === 'SEA' && s.containers?.length ? s.containers : [null]
  return nos.map(no => ({ no, at: p.at, ends, back: p.back, out: p.out }))
}

function demurrageClock(b: PortBox, now: number, isExport: boolean): Clock {
  const ends = time(b.ends)
  if (isNaN(ends)) return { color: GREEN, ms: 0, running: false, days: null, words: 'Free days not entered' }
  if (b.back) {
    const days = b.over ?? begun(time(b.back) - ends)
    return days
      ? { color: RED, ms: 0, running: false, days, words: 'days over the free days' }
      : {
          color: GREEN,
          ms: 0,
          running: false,
          days: null,
          words: isExport ? 'Loaded in the free days' : 'Returned in the free days',
        }
  }
  const left = ends - now
  if (left <= 0) return { color: RED, ms: -left, running: true, days: null, words: 'in demurrage' }
  return { color: left <= SOON * DAY ? AMBER : GREEN, ms: left, running: true, days: null, words: 'until demurrage' }
}

function storageClock(b: PortBox, free: number | null, now: number): Clock {
  const from = time(b.at)
  const ms = Math.max(0, (b.out ? time(b.out) : now) - from)
  const days = begun(ms)
  const color = free != null && days > free ? RED : !b.out && days === free ? AMBER : GREEN
  return b.out
    ? { color, ms, running: false, days, words: 'days stored' }
    : { color, ms, running: true, days: null, words: 'in storage' }
}

/** The two timers of every container: demurrage down (FCL only), storage up */
export function clocksOf(s: Ship, now: number): BoxClocks[] {
  if (s.mode === 'LAND') return []
  return boxesOf(s)
    .filter(b => time(b.at) <= now)
    .map(b => ({
      no: b.no || '',
      size: b.size || '',
      demurrage: hasDemurrage(s) ? demurrageClock(b, now, s.direction === 'EXPORT') : null,
      stored: storageClock(b, s.port?.store_free ?? null, now),
    }))
}

/** The least time left, or else the most time over the free days */
const demurrageRank = (c: Clock) => (c.words === 'in demurrage' ? -c.ms : c.ms)
/** The running timers of the most urgent container, storage first, for the list and for the signs over the cargo in the close-up */
export function urgentClocks(s: Ship, now: number): Clock[] {
  const all = clocksOf(s, now)
  const running = (c: Clock | null): c is Clock => !!c?.running
  const down = all.map(b => b.demurrage).filter(running)
  const up = all.map(b => b.stored).filter(running)
  down.sort((a, b) => demurrageRank(a) - demurrageRank(b))
  up.sort((a, b) => b.ms - a.ms)
  return [...up.slice(0, 1), ...down.slice(0, 1)]
}

/** The free days of a container are over or end within 3 days, and it is not back yet */
export const freeDaysEnding = (s: Ship, now: number) =>
  clocksOf(s, now).some(b => b.demurrage?.running && b.demurrage.color !== GREEN)
export const inStorage = (s: Ship, now: number) => clocksOf(s, now).some(b => b.stored.running)

const two = (n: number) => String(n).padStart(2, '0')
/** 9 d 04:12:33 */
export function clockText(ms: number) {
  const sec = Math.floor(ms / 1000)
  const d = Math.floor(sec / 86400)
  return `${d ? `${fmtNum(d)} d ` : ''}${two(Math.floor(sec / 3600) % 24)}:${two(Math.floor(sec / 60) % 60)}:${two(sec % 60)}`
}
/** The number of a timer; empty when it has words only */
export const clockNumber = (c: Clock) => (c.running ? clockText(c.ms) : c.days == null ? '' : fmtNum(c.days))

// Days at the port of arrival, of an OFCL export at the port of loading: the free days of the container count down (demurrage, detention), the days in storage count up.
// An import has one total of free days: demurrage uses it until the container leaves the port, detention the rest until it is back empty.
// An export has no demurrage: storage runs from the gate in of the full containers, detention from the gate out of the empty ones, both until they are loaded.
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
  /** of an export: the empty container was picked up */
  since?: string | null
  /** the free days end; null when nobody entered them */
  ends: string | null
  back: string | null
  /** days charged after the return, when the container has days of its own */
  over?: number | null
  /** those of them in the port, once it left */
  port_over?: number | null
  out: string | null
}

export type Port = {
  /** arrived, or for an export entered the port; nothing counts before that */
  at: string | null
  /** of an export: the empty containers were picked up; detention counts from there */
  since?: string | null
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
  boxes?: {
    over: number | null
    running: boolean
    cost: number | null
    cur: string | null
    /** a container left the port: the days over the free ones before and after that, and the cost of the first */
    gone?: boolean
    port_over?: number | null
    away_over?: number | null
    port_cost?: number | null
  }
  /** every container that arrived, for its timers */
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
/** From the start to the end, or to now while it still runs */
function span(start: string | null | undefined, end: string | null, now: number) {
  const from = time(start)
  const to = time(end)
  return isNaN(from) || from > now ? null : { from, to: isNaN(to) ? now : to, running: isNaN(to) }
}

/** Counted per container by the database: the most days over the free ones, and the price of all of them together */
const ofBoxes = (b: NonNullable<Port['boxes']>, free: number | null, left: number): Demurrage => ({
  ...{ free, over: Number(b.over), left: b.over ? -b.over * DAY : left, running: b.running },
  ...{ cost: b.cost, currency: b.cur || '', source: '' },
})

/** Demurrage is a tariff of the carrier for full containers of one shipper and one consignee only */
const hasDemurrage = (s: Ship) => s.mode === 'SEA' && (!s.load || s.load === 'OFCL')

/** The first of the free days: the arrival, for an export the day the empty containers were picked up */
const freeFrom = (s: Ship, p: Port | PortBox) => (s.direction === 'EXPORT' ? p.since : p.at)

/** Demurrage and detention together */
function freeDaysOf(s: Ship, now: number): Demurrage | null {
  const at = s.port && hasDemurrage(s) ? span(freeFrom(s, s.port), s.port.back, now) : null
  if (!at || !s.port) return null
  const free = s.port.free ?? null
  const left = free == null ? 0 : at.from + free * DAY - at.to
  const over = free == null ? 0 : begun(-left)
  return s.port.boxes
    ? ofBoxes(s.port.boxes, free, left)
    : { free, left, over, running: at.running, ...costOf(free, over, s.port) }
}

/** When all of it was out of the port: the last container with a day of its own, else the day of the shipment */
function outOf(p: Port) {
  const outs = p.each?.length ? p.each.map(b => time(b.out)) : [NaN]
  return outs.some(isNaN) ? time(p.out) : Math.max(...outs)
}
/** An import whose containers left the port: the days before that are demurrage, the later ones detention */
const leftPort = (s: Ship, now: number) => !!s.port && (s.port.boxes ? !!s.port.boxes.gone : outOf(s.port) <= now)

export function demurrageOf(s: Ship, now: number): Demurrage | null {
  if (s.direction === 'EXPORT') return null
  const all = freeDaysOf(s, now)
  if (!all || !s.port || !leftPort(s, now)) return all
  const { boxes, at } = s.port
  if (boxes) {
    // some containers may still be in the port
    const running = clocksOf(s, now).some(b => b.demurrage?.running)
    return { ...all, over: Number(boxes.port_over), running, cost: boxes.port_cost ?? null }
  }
  const left = all.free == null ? 0 : time(at) + all.free * DAY - outOf(s.port)
  const over = Math.min(all.over, begun(-left))
  return { ...all, left, over, running: false, ...costOf(all.free, over, s.port) }
}

/** What detention gets of the free days: those that began in the port are used */
const freeAfterPort = (p: Port, free: number) => Math.max(0, free - begun(outOf(p) - time(p.at)))
/** All days without those in the port */
function withoutPort(all: Demurrage, port: Demurrage, p: Port): Demurrage {
  const cost = all.cost == null || port.cost == null ? null : all.cost - port.cost
  if (p.boxes) return { ...all, free: null, over: Number(p.boxes.away_over), cost }
  return { ...all, free: all.free == null ? null : freeAfterPort(p, all.free), over: all.over - port.over, cost }
}
/** The days outside the port, from the free days that demurrage left over; for an export all of its days */
export function detentionOf(s: Ship, now: number): Demurrage | null {
  const all = freeDaysOf(s, now)
  if (s.direction === 'EXPORT') return all
  const port = demurrageOf(s, now)
  return all && port && s.port && leftPort(s, now) ? withoutPort(all, port, s.port) : null
}

export function storageOf(s: Ship, now: number): Storage | null {
  const at = s.port && s.mode !== 'LAND' ? span(s.port.at, s.port.out, now) : null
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
export type BoxClocks = {
  no: string
  size: string
  demurrage: Clock | null
  detention: Clock | null
  /** null for an export before its containers entered the port */
  stored: Clock | null
}

/** The containers that arrived. Without a list of them the days of the shipment count for each, or for the shipment as a whole */
function boxesOf(s: Ship): PortBox[] {
  const p = s.port
  if (!p) return []
  if (p.each?.length) return p.each
  const at = time(freeFrom(s, p))
  const ends = isNaN(at) || p.free == null ? null : new Date(at + p.free * DAY).toISOString()
  const nos: (string | null)[] = s.mode === 'SEA' && s.containers?.length ? s.containers : [null]
  return nos.map(no => ({ no, at: p.at, since: p.since, ends, back: p.back, out: p.out }))
}

/** A clock that stopped: the days over the free ones, or what happened within them */
const stopped = (days: number, words: string): Clock =>
  days > 0
    ? { color: RED, ms: 0, running: false, days, words: 'days over the free days' }
    : { color: GREEN, ms: 0, running: false, days: null, words }
/** The free days run down, then the time over them runs up, from `since` at the earliest */
function countdown(ends: number, since: number, now: number, [until, over]: [string, string]): Clock {
  const left = ends - now
  return left <= 0
    ? { color: RED, ms: now - Math.max(ends, since), running: true, days: null, words: over }
    : { color: left <= SOON * DAY ? AMBER : GREEN, ms: left, running: true, days: null, words: until }
}
const NO_FREE_DAYS: Clock = { color: GREEN, ms: 0, running: false, days: null, words: 'Free days not entered' }
/** It left the port of an import: from then on detention counts */
const isAway = (b: PortBox, now: number) => time(b.out) <= now
const overAtAll = (b: PortBox) => b.over ?? begun(time(b.back) - time(b.ends))
const overInPort = (b: PortBox) => b.port_over ?? begun(time(b.out) - time(b.ends))

function demurrageClock(b: PortBox, now: number): Clock {
  const ends = time(b.ends)
  if (isNaN(ends)) return NO_FREE_DAYS
  if (isAway(b, now)) return stopped(overInPort(b), 'Left the port in the free days')
  if (b.back) return stopped(overAtAll(b), 'Returned in the free days')
  return countdown(ends, 0, now, ['until demurrage', 'in demurrage'])
}
function detentionClock(b: PortBox, now: number): Clock | null {
  const ends = time(b.ends)
  if (isNaN(ends) || !isAway(b, now)) return null
  if (b.back) return stopped(overAtAll(b) - overInPort(b), 'Returned in the free days')
  return countdown(ends, time(b.out), now, ['until detention', 'in detention'])
}
/** For an export `back` is the loading on the vessel */
function exportClock(b: PortBox, now: number): Clock | null {
  if (!(time(b.since) <= now)) return null
  const ends = time(b.ends)
  if (isNaN(ends)) return NO_FREE_DAYS
  if (b.back) return stopped(overAtAll(b), 'Loaded in the free days')
  return countdown(ends, 0, now, ['until detention', 'in detention'])
}
function freeClocks(b: PortBox, s: Ship, now: number): Pick<BoxClocks, 'demurrage' | 'detention'> {
  if (!hasDemurrage(s)) return { demurrage: null, detention: null }
  if (s.direction === 'EXPORT') return { demurrage: null, detention: exportClock(b, now) }
  return { demurrage: demurrageClock(b, now), detention: detentionClock(b, now) }
}

function storageClock(b: PortBox, free: number | null, now: number): Clock | null {
  const from = time(b.at)
  if (!(from <= now)) return null
  const ms = Math.max(0, (b.out ? time(b.out) : now) - from)
  const days = begun(ms)
  const color = free != null && days > free ? RED : !b.out && days === free ? AMBER : GREEN
  return b.out
    ? { color, ms, running: false, days, words: 'days stored' }
    : { color, ms, running: true, days: null, words: 'in storage' }
}

/** The timers of every container: demurrage down (import), detention down (an import that left the port, or an export), both OFCL only; storage up */
export function clocksOf(s: Ship, now: number): BoxClocks[] {
  if (s.mode === 'LAND') return []
  return boxesOf(s)
    .filter(b => time(b.at) <= now || time(freeFrom(s, b)) <= now)
    .map(b => ({
      no: b.no || '',
      size: b.size || '',
      ...freeClocks(b, s, now),
      stored: storageClock(b, s.port?.store_free ?? null, now),
    }))
}

/** The least time left, or else the most time over the free days */
const freeRank = (c: Clock) => (c.color === RED ? -c.ms : c.ms)
/** The timer of the free days that runs now: demurrage in the port, detention after it */
const freeClock = (b: BoxClocks) => b.detention ?? b.demurrage
/** The running timers of the most urgent container, storage first, for the list and for the signs over the cargo in the close-up */
export function urgentClocks(s: Ship, now: number): Clock[] {
  const all = clocksOf(s, now)
  const running = (c: Clock | null): c is Clock => !!c?.running
  const down = all.map(freeClock).filter(running)
  const up = all.map(b => b.stored).filter(running)
  down.sort((a, b) => freeRank(a) - freeRank(b))
  up.sort((a, b) => b.ms - a.ms)
  return [...up.slice(0, 1), ...down.slice(0, 1)]
}

/** The free days of a container are over or end within 3 days, and it is not back yet */
export const freeDaysEnding = (s: Ship, now: number) =>
  clocksOf(s, now)
    .map(freeClock)
    .some(c => c?.running && c.color !== GREEN)
export const inStorage = (s: Ship, now: number) => clocksOf(s, now).some(b => b.stored?.running)

const two = (n: number) => String(n).padStart(2, '0')
/** 9 d 04:12:33 */
export function clockText(ms: number) {
  const sec = Math.floor(ms / 1000)
  const d = Math.floor(sec / 86400)
  return `${d ? `${fmtNum(d)} d ` : ''}${two(Math.floor(sec / 3600) % 24)}:${two(Math.floor(sec / 60) % 60)}:${two(sec % 60)}`
}
/** The number of a timer; empty when it has words only */
export const clockNumber = (c: Clock) => (c.running ? clockText(c.ms) : c.days == null ? '' : fmtNum(c.days))

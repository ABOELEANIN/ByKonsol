// Days at the port of arrival: the free days of the container count down (demurrage), the days in storage count up.
import type { Ship } from './mapLib'

const DAY = 86_400_000
/** The countdown asks for attention this many days before the free days end */
const SOON = 3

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
}
/** `cost` is null when nobody entered a price: then only days are shown */
type Cost = { cost: number | null; currency: string }
export type Demurrage = Cost & { free: number | null; left: number; over: number; running: boolean }
export type Storage = Cost & { days: number; free: number | null; over: number; running: boolean }

const time = (at?: string | null) => (at ? Date.parse(at) : NaN)
/** A day that has begun counts as a day */
const begun = (ms: number) => Math.max(0, Math.ceil(ms / DAY))
const costOf = (days: number, price?: number | null, currency?: string | null): Cost => ({
  cost: price == null ? null : days * price,
  currency: currency || '',
})
/** From the arrival to the end, or to now while it still runs */
function span(p: Port, end: string | null, now: number) {
  const from = time(p.at)
  const to = time(end)
  return isNaN(from) || from > now ? null : { from, to: isNaN(to) ? now : to, running: isNaN(to) }
}

export function demurrageOf(s: Ship, now: number): Demurrage | null {
  const at = s.port && s.mode === 'SEA' ? span(s.port, s.port.back, now) : null
  if (!at || !s.port) return null
  const free = s.port.free ?? null
  const left = free == null ? 0 : at.from + free * DAY - at.to
  const over = free == null ? 0 : begun(-left)
  return { free, left, over, running: at.running, ...costOf(over, s.port.day, s.port.cur) }
}

export function storageOf(s: Ship, now: number): Storage | null {
  const at = s.port && s.mode !== 'LAND' ? span(s.port, s.port.out, now) : null
  if (!at || !s.port) return null
  const free = s.port.store_free ?? null
  const days = begun(at.to - at.from)
  const over = free == null ? 0 : Math.max(0, days - free)
  // without the free storage days nobody knows how many days are charged
  return {
    days,
    free,
    over,
    running: at.running,
    ...costOf(over, free == null ? null : s.port.store_day, s.port.store_cur),
  }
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

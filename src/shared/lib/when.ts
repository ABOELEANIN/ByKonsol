// Every date and time a person reads or types goes through here, so that it is in the time zone of that person (docs/adr/0081).
// The zone comes from the server with the page (shared/ui/TimeZone.tsx). Without one it is the zone of the device. On the server
// there is no zone of "the" person: a page made there hands it over as { timeZone: me.time_zone }.
type At = string | number | Date
type Lang = Intl.LocalesArgument
type How = Intl.DateTimeFormatOptions

let own: string | undefined

/** Whether this browser knows the zone: an old one may not know a new name */
export function knownZone(zone: string | null | undefined): zone is string {
  if (!zone) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    return true
  } catch {
    return false
  }
}
export const setZone = (zone: string | null | undefined) => {
  own = knownZone(zone) ? zone : undefined
}
/** The zone in which dates are shown now */
export const zoneNow = () => own ?? Intl.DateTimeFormat().resolvedOptions().timeZone

const inZone = (how?: How): How => ({ ...how, timeZone: how?.timeZone ?? own })

/** A day of the calendar and not a moment: 2026-12-31, or midnight UTC, which is how a day without an hour is saved. It is the
 *  same day for every reader. */
export const isDay = (at: At) =>
  typeof at === 'string' && /^\d{4}-\d\d-\d\d([T ]00:00(:00(\.0+)?)?(Z|[+-]00(:?00)?))?$/.test(at)

/** A day with its hour */
export const momentText = (at: At, lang?: Lang, how?: How) => new Date(at).toLocaleString(lang, inZone(how))
/** Only the day */
export const dayText = (at: At, lang?: Lang, how?: How) =>
  new Date(at).toLocaleDateString(lang, isDay(at) ? { ...how, timeZone: 'UTC' } : inZone(how))
/** Only the hour */
export const hourText = (at: At, lang?: Lang, how?: How) => new Date(at).toLocaleTimeString(lang, inZone(how))

const clocks = new Map<string, Intl.DateTimeFormat>()
function clock(zone: string | undefined) {
  const made = clocks.get(zone ?? '')
  if (made) return made
  const two = '2-digit'
  const clock = new Intl.DateTimeFormat('en-GB-u-ca-gregory-nu-latn', {
    ...{ timeZone: zone, hourCycle: 'h23', year: 'numeric', month: two, day: two, hour: two, minute: two, second: two },
  } as How)
  clocks.set(zone ?? '', clock)
  return clock
}
/** 2026-12-31T14:05:09 as the clock on the wall shows it */
function wall(at: Date, zone = own) {
  const p = Object.fromEntries(
    clock(zone)
      .formatToParts(at)
      .map(x => [x.type, x.value]),
  )
  return `${p.year.padStart(4, '0')}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`
}
/** How far a zone is ahead of world time at a moment, in milliseconds */
const ahead = (t: number, zone = own) => Date.parse(`${wall(new Date(t), zone)}Z`) - Math.floor(t / 1000) * 1000
/** UTC+02:00 */
export function offsetText(zone: string, t = Date.now()) {
  const minutes = Math.round(ahead(t, zone) / 60_000)
  const two = (n: number) => String(n).padStart(2, '0')
  return `UTC${minutes < 0 ? '-' : '+'}${two(Math.floor(Math.abs(minutes) / 60))}:${two(Math.abs(minutes) % 60)}`
}

/** A saved moment as a date-and-time box wants it: 2026-12-31T14:05 */
export function toBox(at: At | null | undefined): string {
  const d = at ? new Date(at) : null
  return d && !isNaN(d.getTime()) ? wall(d).slice(0, 16) : ''
}
/** What was typed in a date-and-time box, as the moment to save; '' for an empty box */
export function fromBox(box: string): string {
  if (isDay(box)) return new Date(box).toISOString()
  const t = box ? Date.parse(`${box}Z`) : NaN
  if (isNaN(t)) return ''
  // the zone may change its clock between the two, so it is asked again at the moment that was found
  return new Date(t - ahead(t - ahead(t))).toISOString()
}

/** 2026-12-31, the day of a moment; a day without an hour stays as it is */
export const isoDay = (at: At | null | undefined) =>
  at && isDay(at) ? String(at).slice(0, 10) : toBox(at).slice(0, 10)
/** 2026-12-31 14:05 */
export const isoMinute = (at: At | null | undefined) => toBox(at).replace('T', ' ')

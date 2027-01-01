// Every date and time a person reads or types goes through here, so that it is in the time zone of that person (docs/adr/0081).
// The zone comes from the server with the page (shared/ui/TimeZone.tsx). Without one it is the zone of the device. On the server
// there is no zone of "the" person: a page made there shows its dates with <When />.
type At = string | number | Date
type Lang = Intl.LocalesArgument
type How = Intl.DateTimeFormatOptions

let own: string | undefined
let office = 'UTC'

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
/** The zone of the country of the organization: "today" in a record is its day (docs/adr/0091). Without one it is world time, as in
 *  the database (public.fn_today). */
export const setOffice = (zone: string | null | undefined) => {
  office = knownZone(zone) ? zone : 'UTC'
}
/** The zone that was set, if any */
export const ownZone = () => own

const inZone = (how?: How): How => ({ timeZone: own, ...how })

/** A day of the calendar and not a moment: 2026-12-31, or midnight UTC, which is how a day without an hour is saved. It is the
 *  same day for every reader. */
export const isDay = (at: At) =>
  typeof at === 'string' && /^\d{4}-\d\d-\d\d/.test(at) && Date.parse(at) % 86_400_000 === 0

/** The language of the page. In English the device decides how a date is written: 31/12 or 12/31. */
const written = (lang: Lang) => {
  const page = typeof document === 'undefined' ? 'en' : document.documentElement.lang
  return lang ?? (page && page !== 'en' ? page : undefined)
}

/** A day with its hour */
export const momentText = (at: At, lang?: Lang, how?: How) => new Date(at).toLocaleString(written(lang), inZone(how))
/** Only the day */
export const dayText = (at: At, lang?: Lang, how?: How) =>
  new Date(at).toLocaleDateString(written(lang), isDay(at) ? { ...how, timeZone: 'UTC' } : inZone(how))
/** Only the hour */
export const hourText = (at: At, lang?: Lang, how?: How) => new Date(at).toLocaleTimeString(written(lang), inZone(how))

/** 2026-12-31T14:05:09 as the clock on the wall shows it: Swedish writes a date this way */
const wall = (at: Date, zone = own) => at.toLocaleString('sv-SE', { timeZone: zone }).replace(' ', 'T')
/** How far a zone is ahead of world time at a moment, in milliseconds */
export const ahead = (t: number, zone = own) => Date.parse(`${wall(new Date(t), zone)}Z`) - Math.floor(t / 1000) * 1000

/** A saved moment as a date-and-time box wants it: 2026-12-31T14:05 */
export function toBox(at: At | null | undefined): string {
  const d = new Date(at || NaN)
  return isNaN(+d) ? '' : wall(d).slice(0, 16)
}
/** What was typed in a date-and-time box, as the moment to save; '' for an empty box */
export function fromBox(box: string): string {
  if (!box) return ''
  if (isDay(box)) return new Date(box).toISOString()
  const t = Date.parse(`${box}Z`)
  // the zone may change its clock between the two, so it is asked again at the moment that was found
  return new Date(t - ahead(t - ahead(t))).toISOString()
}

/** 2026-12-31, the day of a moment; a day without an hour stays as it is */
export const isoDay = (at: At | null | undefined) =>
  at && isDay(at) ? String(at).slice(0, 10) : toBox(at).slice(0, 10)
/** Today as a record has it, the same day as public.fn_today in the database */
export const officeToday = () => wall(new Date(), office).slice(0, 10)
/** 2026-12-31 14:05 */
export const isoMinute = (at: At | null | undefined) => toBox(at).replace('T', ' ')

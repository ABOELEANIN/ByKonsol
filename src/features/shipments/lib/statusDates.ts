// The dates of a shipment that lead to its status on My MAP (public.fn_shipment_dates), besides departure and arrival.
import { toBox } from './journey'

/** An event of Master Data (md.evt) and when it happened */
export type StatusDate = { code: string; name: string; at: string | null }
export type StatusDatesForm = Record<string, string>

export const statusDatesForm = (dates: StatusDate[]): StatusDatesForm =>
  Object.fromEntries(dates.map(d => [d.code, toBox(d.at)]))

/** Only what was changed goes to the database, in world time: a box has no seconds, so an untouched date would lose them */
export const statusDatesToSave = (dates: StatusDate[], form: StatusDatesForm): StatusDatesForm =>
  Object.fromEntries(
    dates
      .filter(d => form[d.code] !== toBox(d.at))
      .map(d => [d.code, form[d.code] ? new Date(form[d.code]).toISOString() : '']),
  )

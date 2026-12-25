// A shortage of a lot in a free zone: how much of it a paper covers, and the duty on the rest.
import { minus } from '@/shared/lib/exact'

export type Accepted = { accepted_as: string; accepted_qty: string; accepted_pct: string; accepted_ref: string }
export type AcceptedRow = {
  accepted_as?: string | null
  accepted_qty?: number | null
  accepted_pct?: number | null
  accepted_ref?: string | null
  /** duty on one unit by its import; empty when the import does not say */
  duty_each?: number | null
  currency?: string | null
}
export const NONE: Accepted = { accepted_as: '', accepted_qty: '', accepted_pct: '', accepted_ref: '' }

export const ACCEPTED = [
  { value: '', label: 'Not accepted: duty is due' },
  { value: 'LOSS_REPORT', label: 'Share of loss in a report of the Industrial Control Authority' },
  { value: 'EVAPORATION', label: 'Goods that evaporate' },
]

export const acceptedOf = (l: AcceptedRow): Accepted => ({
  accepted_as: l.accepted_as || '',
  accepted_qty: l.accepted_qty?.toString() ?? '',
  accepted_pct: l.accepted_pct?.toString() ?? '',
  accepted_ref: l.accepted_ref || '',
})

/** Counted less what the book says; null while nothing was counted. Rounded, because 0.3 - 0.1 is not 0.2 in a computer. */
export const difference = (book: number, counted: string) =>
  counted.trim() === '' || !Number.isFinite(Number(counted)) ? null : minus(counted, [book], 6)

/** What is missing from the book; 0 when nothing is, or when nothing was counted yet */
export const missing = (book: number, counted: string) => Math.max(0, -(difference(book, counted) ?? 0))

/** The duty on what is missing and not accepted; null when the import does not say its value or its rate */
export const dutyOnRest = (l: AcceptedRow & { book: number }, at: Accepted & { counted: string }) =>
  l.duty_each == null
    ? null
    : Math.max(0, missing(l.book, at.counted) - (at.accepted_as ? Number(at.accepted_qty) || 0 : 0)) * l.duty_each

/** Without a shortage there is nothing to accept */
export const acceptedToSave = (book: number, at: Accepted & { counted: string }): Accepted =>
  missing(book, at.counted) ? at : NONE

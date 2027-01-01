// Small text and number helpers shared by several screens.
import { officeToday } from './when'

/** Escape text for safe use inside HTML. */
export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** File size as KB or MB. */
export const formatSize = (n: number) =>
  n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`

/** "1 step", "3 steps", "3 STEPS". The translation check reads the word and its plural from the call: use this, not a lone "s". */
export const plural = (n: number, word: string) =>
  `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : word === word.toUpperCase() ? 'S' : 's'}`

/** Today's date as YYYY-MM-DD for a record: the day in the country of the organization, as the database counts it. */
export const todayIso = officeToday

// Message text of anything thrown (Error, Supabase/PostgREST error object, string).
export const errorText = (e: unknown): string => {
  if (e instanceof Error) return e.message
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message)
  return String(e ?? '')
}

type Typed = number | string | null | undefined
/** The price of one unit from the value of a line, as numbers come from the database or a form; null without a quantity */
export const unitPrice = (value: Typed, quantity: Typed) => {
  const all = value == null || value === '' ? NaN : Number(value)
  const each = all / Number(quantity || NaN)
  return Number.isFinite(each) ? each : null
}

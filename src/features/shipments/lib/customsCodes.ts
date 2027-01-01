/**
 * The HS code of the company beside the one customs accepted, and what changed after a declaration (public.fn_hs_accepted and
 * public.fn_declaration_news, docs/adr/0098).
 */
export type HsLine = {
  line: string
  declaration: string | null
  line_no: number
  item: string | null
  name: string | null
  value: number | null
  currency: string | null
  company: string
  accepted: string | null
  on: string | null
  reference: string | null
  note: string | null
  by: string | null
  /** The duty in percent with each code; empty: the rate is not known */
  duty: number | null
  duty_accepted: number | null
  difference: number | null
  differs: boolean
  decision: 'OPEN_DISPUTE' | 'NO_DISPUTE' | null
  why: string | null
  decided_by: string | null
  decided_at: string | null
}
export type HsAccepted = { may: boolean; decides: boolean; lines: HsLine[] }
export const DECISIONS = { OPEN_DISPUTE: 'Open a dispute', NO_DISPUTE: 'Accept without a dispute' }
export const replaced = (lines: HsLine[], one: HsLine) => lines.map(l => (l.line === one.line ? one : l))
const percent = (n: number | null) => (n === null ? '?' : `${n} %`)
export const dutyOf = (l: HsLine) => (l.accepted ? `${percent(l.duty)} / ${percent(l.duty_accepted)}` : percent(l.duty))
export const moneyOf = (l: HsLine) =>
  l.difference ? `${l.difference > 0 ? '+' : ''}${l.difference.toFixed(2)} ${l.currency ?? ''}`.trim() : null

type Place = { declaration: string | null; line: number | null; field: string }
type Now = Place & { draft: boolean; declared: string | null; shipment: string }
type Change = Place & { before: string | null; after: string; followed: boolean; at: string; by: string | null }
export type DeclarationNews = { now: Now[]; changes: Change[] }
const FIELDS: Record<string, string> = {
  HS_CODE: 'HS code',
  QUANTITY_OF: 'Quantity',
  PRICE_OF: 'Price',
  LOADING_PORT: 'Port of loading',
  DISCHARGE_PORT: 'Port of discharge',
  ACID_NUMBER: 'ACID',
  UCRD_NUMBER: 'UCRD',
}
export const fieldName = (field: string) => FIELDS[field] ?? field
export const placeOf = (p: Place) => [p.declaration ?? '—', p.line].filter(x => x !== null).join(' / ')

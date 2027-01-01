// Export money that came in, and what the programmes of the list could bring for the exports of the organization.
import { todayIso } from '@/shared/lib/format'

type N = number | null
type S = string | null
export type Receipt = {
  id: number
  amount: number
  received_on: string
  reference: string
  note: S
  reverses_id: N
  reversed: boolean
}
export type ExportMoney = {
  declaration_id: string
  declaration_no: S
  released_on: S
  currency: string
  /** Country of the port of discharge */
  to: S
  value: N
  received: number
  received_pct: N
  receipts: Receipt[]
}
/** An estimate for one export line under one programme. Nothing of it was claimed or approved. */
export type Expected = {
  programme: string
  /** Whether a person confirmed the legal source of the programme */
  confirmed: boolean
  apply_by: S
  declaration_no: S
  line_no: number
  goods: S
  released_on: string
  currency: string
  open_value: N
  rate_pct: number
  /** More than one rate fits: the lowest is taken */
  several: boolean
  /** What the support adds for goods under an own registered trademark */
  trademark_pct: N
  expected: N
  /** The local share the programme asks for, and the one worked out from the lots of the export */
  local_pct: N
  local_share: N
  missing: keyof typeof MISSING | null
}
export type ForecastHome = { exports: ExportMoney[]; expected: Expected[] }

export const MISSING = {
  VALUE: 'The value or the exchange rate of the export is missing',
  PLACE: 'The port of discharge is missing',
  LATE: 'The last day to apply is over',
  MONEY: 'Not enough money came in from abroad yet',
  LOCAL: 'The local share is lower than the programme asks for',
  LOCAL_OPEN: 'The local share cannot be worked out: materials, lots or their values are missing',
}
export type ReceiptForm = Record<'declaration_id' | 'amount' | 'received_on' | 'reference' | 'note', string>
export const newReceipt = (e: ExportMoney): ReceiptForm => ({
  ...{ declaration_id: e.declaration_id, amount: '', received_on: todayIso(), reference: '', note: '' },
})

/** What is expected per programme and currency: with nothing missing, and all together */
export function sumsOf(list: Expected[]) {
  const sums = new Map<string, { programme: string; currency: string; ready: number; all: number; unknown: number }>()
  for (const e of list) {
    const key = `${e.programme}|${e.currency}`
    const s = sums.get(key) ?? { programme: e.programme, currency: e.currency, ready: 0, all: 0, unknown: 0 }
    const cents = Math.round((e.expected ?? 0) * 100)
    sums.set(key, {
      ...s,
      ready: s.ready + (e.missing ? 0 : cents),
      // after the last day nothing more can be expected
      all: s.all + (e.missing === 'LATE' ? 0 : cents),
      unknown: s.unknown + (e.expected === null ? 1 : 0),
    })
  }
  return [...sums.values()].map(s => ({ ...s, ready: s.ready / 100, all: s.all / 100 }))
}

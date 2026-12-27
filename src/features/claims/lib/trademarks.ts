// Registered trademarks of the organization, and what export support adds for goods under one by the day of the export.
export type Trademark = {
  id: string
  name: string
  registration_no: string
  registered_with: string | null
  registered_on: string
  valid_to: string | null
  note: string | null
}
export type TrademarkRate = {
  id: string
  rate_pct: number
  /** First and last day of release that count; empty: no first or no last day */
  exports_from: string | null
  exports_to: string | null
  source_id: string
  regulation: string
  article: string | null
  confirmed: boolean
}
export type TrademarkForm = Record<keyof Trademark, string>
type RateRow = Record<'rate_pct' | 'exports_from' | 'exports_to' | 'source_id', string> & { id: number }
export type TrademarkRatesForm = { rates: RateRow[] }

const EMPTY: TrademarkForm = {
  ...{ id: '', name: '', registration_no: '', registered_with: '', registered_on: '', valid_to: '', note: '' },
}
/** A trademark as its window shows it; without one, an empty one */
export const trademarkForm = (t?: Trademark): TrademarkForm =>
  t ? { ...EMPTY, ...Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v ?? ''])) } : EMPTY
export const trademarkRatesForm = (list: TrademarkRate[]): TrademarkRatesForm => ({
  rates: list.map((r, i) => ({
    ...{ id: i + 1, rate_pct: String(r.rate_pct), source_id: r.source_id },
    ...{ exports_from: r.exports_from ?? '', exports_to: r.exports_to ?? '' },
  })),
})
/** One more rate, with the source of the last one */
export const withTrademarkRate = (f: TrademarkRatesForm): TrademarkRatesForm => ({
  rates: [
    ...f.rates,
    {
      ...{ id: 1 + Math.max(0, ...f.rates.map(r => r.id)), rate_pct: '', exports_from: '', exports_to: '' },
      source_id: f.rates.at(-1)?.source_id ?? '',
    },
  ],
})

/** The trademarks whose registration held on the day customs released the export */
export const marksOn = (list: Trademark[], releasedAt: string | null) => {
  const day = (releasedAt || '').slice(0, 10)
  return list.filter(t => !!day && t.registered_on <= day && (!t.valid_to || day <= t.valid_to))
}

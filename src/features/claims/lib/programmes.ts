// Export support programmes of the list: their rates per HS code, days and limit, and the boxes of their window.
export type Rate = { sector: string; hs_prefix: string | null; rate_pct: number }
export type Programme = {
  id: string
  name: string
  source_id: string
  exports_from: string
  exports_to: string | null
  apply_by: string | null
  ceiling: number | null
  currency: string | null
  without_zones: boolean
  conditions: string | null
  council: string | null
  /** Country codes the exports have to go to; empty: any country */
  markets: string[] | null
  /** Share of the export value that has to come in from abroad before a claim is sent */
  collected_pct: number | null
  /** Share of the value that has to be local */
  local_pct: number | null
  regulation: string
  article: string | null
  verified_on: string | null
  rates: Rate[]
}
export type RateForm = { id: number } & Record<'sector' | 'hs_prefix' | 'rate_pct', string>
export type ProgrammeForm = {
  without_zones: boolean
  rates: RateForm[]
} & Record<
  | 'id'
  | 'name'
  | 'source_id'
  | 'exports_from'
  | 'exports_to'
  | 'apply_by'
  | 'ceiling'
  | 'currency'
  | 'conditions'
  | 'council'
  | 'markets'
  | 'collected_pct'
  | 'local_pct',
  string
>

const text = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(v))
/** A programme as its window shows it; without one, an empty one with one rate to fill in */
export const programmeForm = (g: Partial<Programme> = {}): ProgrammeForm => ({
  ...{ id: text(g.id), name: text(g.name), source_id: text(g.source_id), conditions: text(g.conditions) },
  ...{ exports_from: text(g.exports_from), exports_to: text(g.exports_to), apply_by: text(g.apply_by) },
  ...{ ceiling: text(g.ceiling), currency: g.currency || 'EGP', without_zones: !!g.without_zones },
  ...{ council: text(g.council), markets: (g.markets ?? []).join(', '), collected_pct: text(g.collected_pct) },
  local_pct: text(g.local_pct),
  rates: g.rates
    ? g.rates.map((r, i) => ({
        ...{ id: i + 1, sector: r.sector },
        ...{ hs_prefix: text(r.hs_prefix), rate_pct: text(r.rate_pct) },
      }))
    : [{ id: 1, sector: '', hs_prefix: '', rate_pct: '' }],
})
export const withRate = (f: ProgrammeForm): ProgrammeForm => ({
  ...f,
  rates: [...f.rates, { id: 1 + Math.max(0, ...f.rates.map(r => r.id)), sector: '', hs_prefix: '', rate_pct: '' }],
})

/** The programme of the list with this name, however it was typed */
export const programmeOf = (list: Programme[], name: string) =>
  list.find(g => g.name.trim().toUpperCase() === name.trim().toUpperCase())

/** Whether a day is after the last day of the programme of a claim */
export const lateFor = (list: Programme[] | undefined, c: { programme: string | null }, day: string) => {
  const last = programmeOf(list || [], c.programme || '')?.apply_by
  return !!last && last < day
}

/** The claim with another programme name; the rates of one programme of the list are not those of another */
export function named<L extends { rate_pct: string }>(
  f: { programme: string; lines: L[] },
  programme: string,
  list: Programme[],
) {
  const same = programmeOf(list, f.programme) === programmeOf(list, programme)
  return { programme, lines: same ? f.lines : f.lines.map(l => ({ ...l, rate_pct: '' })) }
}

/** The rates for goods with this HS code; the closest one first */
export const ratesFor = (g: Pick<Programme, 'rates'>, hs: string | null) => {
  const code = (hs || '').replace(/\D/g, '')
  return g.rates
    .filter(r => code.startsWith(r.hs_prefix || ''))
    .sort((a, b) => (b.hs_prefix || '').length - (a.hs_prefix || '').length)
}

/** Whether customs released the export on a day that counts for the programme */
export const inTime = (g: Pick<Programme, 'exports_from' | 'exports_to'>, releasedAt: string | null) => {
  const day = (releasedAt || '').slice(0, 10)
  return !!day && day >= g.exports_from && (!g.exports_to || day <= g.exports_to)
}

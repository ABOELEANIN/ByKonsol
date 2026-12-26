// What an adjustment changes: the cost before and after, and the same amounts seen as money paid and as cost of goods.
import { money } from '@/features/obligations/parts'
import { add, round, times } from '@/shared/lib/exact'
import type { Accounting, Adjustment, Lot, Place } from './adjustments'

type Amounts = Pick<Adjustment, 'parts'>
export const partsAs = (a: Amounts, how: Accounting | null) =>
  add(a.parts.filter(p => p.accounting === how).map(p => p.amount))
/** All of it: the money that customs asks for or gives back */
export const wholeOf = (a: Amounts) => add(a.parts.map(p => p.amount))

/** The cost of a lot before this adjustment, after it, and per unit. Unknown stays unknown. */
export function beforeAfter(l: Pick<Lot, 'base_total' | 'earlier' | 'capitalised' | 'qty'>) {
  const before = l.base_total === null ? null : add([l.base_total, l.earlier])
  const after = before === null ? null : add([before, l.capitalised])
  const each = (n: number | null) => (n === null ? null : round(n / l.qty, 6))
  return {
    ...{ before, after, unitBefore: each(before), unitAfter: each(after), unitDifference: each(l.capitalised) },
    percent: before ? round((l.capitalised / before) * 100) : null,
  }
}
export function totals(a: Pick<Adjustment, 'lots'>) {
  const known = a.lots.every(l => l.base_total !== null)
  const sum = (of: (l: Lot) => number | null) => (known ? add(a.lots.map(of)) : null)
  const before = sum(l => beforeAfter(l).before)
  const change = add(a.lots.map(l => l.capitalised))
  return {
    ...{ before, change, after: sum(l => beforeAfter(l).after) },
    percent: before ? round((change / before) * 100) : null,
  }
}
export const placed = (a: Pick<Adjustment, 'lots'>, place: Place) => add(a.lots.map(l => l.places[place]))

/** Counts for the cost of the goods */
export const counts = (a: Pick<Adjustment, 'status'>) => !['DRAFT', 'REVIEWED', 'WITHDRAWN'].includes(a.status)

/** The adjustments that count, summed by what they have in common */
export function grouped(list: Adjustment[], by: (a: Adjustment) => string) {
  const live = list.filter(counts)
  return [...new Set(live.map(a => `${by(a)}\n${a.currency}`))].sort().map(key => {
    const [name = '', currency = ''] = key.split('\n')
    const mine = live.filter(a => by(a) === name && a.currency === currency)
    const as = (how: Accounting) => add(mine.map(a => partsAs(a, how)))
    return {
      ...{ name, currency, count: mine.length, whole: add(mine.map(wholeOf)) },
      ...{ cost: as('COST_OF_GOODS'), expense: as('EXPENSE'), back: as('RECEIVABLE'), memo: as('MEMO') },
    }
  })
}

/** How the new cost of a lot came out, for VIEW CALCULATION */
export function costSteps(l: Lot, currency: string) {
  const b = beforeAfter(l)
  const sum = (n: number | null) => `${money(n)} ${currency}`
  const unit = l.uom ?? ''
  return [
    {
      what: 'Landed cost before',
      how: `${money(l.base_total)} + ${money(l.earlier)}`,
      result: sum(b.before),
    },
    { what: 'Landed cost after', how: `${money(b.before)} + ${money(l.capitalised)}`, result: sum(b.after) },
    {
      what: 'Cost of one unit',
      how: `${money(b.after)} ÷ ${l.qty} ${unit}`,
      result: b.unitAfter === null ? '—' : `${b.unitAfter} ${currency}`,
    },
    {
      what: 'Material in stock',
      how: `${money(l.capitalised)} × ${l.raw_qty} ÷ ${l.qty}`,
      result: sum(l.qty ? times(l.capitalised, l.raw_qty / l.qty) : null),
    },
  ]
}

type Rated = Pick<Adjustment, 'currency' | 'source_currency' | 'book_rate' | 'fx_how' | 'fx_on' | 'fx_source'>
/** The rate between the currency of customs and the books, the way round it was written down; empty when both are the same */
export function rateText(a: Rated) {
  if (a.book_rate === null || a.source_currency === a.currency) return ''
  const [one, other] = a.fx_how === 'DIVIDE' ? [a.currency, a.source_currency] : [a.source_currency, a.currency]
  return [`1 ${one} = ${a.book_rate} ${other}`, a.fx_on, a.fx_source].filter(Boolean).join(' · ')
}

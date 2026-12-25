// How the amounts of a settlement came out, line by line, for VIEW CALCULATION, and the sums of many.
import { money } from '@/features/obligations/parts'
import { add } from '@/shared/lib/exact'
import type { Calc, Code, Settlement, Sum } from './settlements'

const pct = (n: number | null) => (n === null ? '?' : `${n} %`)

/** Duty first, then the charge of each part of it, then the VAT once, then the total */
export function settlementSteps(s: Pick<Settlement, 'principal' | 'other_duty' | 'vat_on_duty' | 'currency' | 'calc'>) {
  const c: Calc = s.calc
  const sum = (n: number | null) => `${money(n)} ${s.currency}`
  const parts = c.parts.map((p, i) => ({
    what: `Charge of part ${i + 1}`,
    how: `${money(p.amount)} × ${pct(c.month_pct)} × ${p.months} (${p.from} → ${p.until})`,
    result: sum(p.charge),
  }))
  const all = [s.principal, c.charge, c.vat, s.other_duty, s.vat_on_duty].map(money).join(' + ')
  return [
    ...parts,
    {
      what: 'Additional monthly charge',
      how: parts.length ? parts.map(p => p.result).join(' + ') : '0',
      result: sum(c.charge),
    },
    { what: 'VAT on the monthly charge', how: `${money(c.charge)} × ${pct(c.vat_pct)}`, result: sum(c.vat) },
    { what: 'Total', how: all, result: sum(c.total) },
  ]
}

export const sumOf = (s: { sums: Sum[] }, code: Code) => s.sums.find(x => x.code === code)
/** What is still open on one amount; unknown stays unknown */
export const openOf = (x: Sum | undefined) => (!x || x.amount === null ? null : add([x.amount, -x.paid]))
const whole = (sums: Sum[], of: (x: Sum) => number | null) =>
  sums.some(x => of(x) === null) ? null : add(sums.map(x => of(x) ?? 0))
export const totalOf = (s: { sums: Sum[] }) => whole(s.sums, x => x.amount)
export const openTotal = (s: { sums: Sum[] }) => whole(s.sums, x => openOf(x))

/** The sum of what is known; when nothing of it is known, the sum is not known either */
const known = (amounts: (number | null | undefined)[]) => {
  const said = amounts.filter(n => typeof n === 'number')
  return said.length ? add(said) : null
}

/** One line per currency. Withdrawn settlements count for nothing; an unknown amount is counted apart, never as 0. */
export function sumsByCurrency(list: Settlement[]) {
  const live = list.filter(s => s.internal !== 'WITHDRAWN')
  return [...new Set(live.map(s => s.currency))].sort().map(currency => {
    const mine = live.filter(s => s.currency === currency)
    const of = (code: Code) => known(mine.map(s => sumOf(s, code)?.amount))
    return {
      ...{ currency, duty: of('DUTY_PRINCIPAL_DUE'), charge: of('ADDITIONAL_CUSTOMS_CHARGE') },
      ...{
        vat: of('VAT_ON_ADDITIONAL_CUSTOMS_CHARGE'),
        other: known([of('OTHER_DUTY_ADJUSTMENT'), of('OTHER_VAT_ADJUSTMENT')]),
      },
      ...{ total: known(mine.map(totalOf)), open: known(mine.map(openTotal)) },
      unknown: mine.filter(s => totalOf(s) === null).length,
    }
  })
}

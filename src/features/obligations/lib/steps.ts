// How the numbers of the page came out, line by line, for VIEW CALCULATION.
import { add, minus } from '@/shared/lib/exact'
import type { Charge, Cover, Release } from './obligations'

export const money = (n: number | null | undefined) =>
  n === null || n === undefined
    ? '—'
    : n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function chargeSteps(c: Charge, currency: string) {
  const sum = (n: number | null) => `${money(n)} ${currency}`
  const minusAll = [c.reduced, c.exempt, c.paid, c.discharged].map(money).join(' − ')
  return [
    {
      what: 'Still open',
      how: `${money(c.assessed)} + ${money(c.increased)} − ${minusAll}`,
      result: sum(c.outstanding),
    },
    {
      what: 'To pay now',
      how: `${money(c.outstanding)} − ${money(c.suspended)} − ${money(c.deferred)}`,
      result: sum(c.payable),
    },
  ]
}
export const coverSteps = (c: Cover) => [
  {
    what: 'Without a guarantee',
    how: `${money(c.needed)} − ${money(c.covered)}`,
    result: `${money(c.unsecured)} ${c.currency}`,
  },
]
export const releaseSteps = (r: Release) => {
  const duty = r.taxes.find(t => t.tax_type === 'DUTY')
  if (!duty) return []
  return [
    {
      what: 'Duty still to pay',
      how: `${money(duty.amount)} − ${money(r.credit)} − ${money(duty.paid ?? 0)}`,
      result: `${money(minus(duty.amount ?? 0, [r.credit, duty.paid ?? 0]))} ${r.currency ?? ''}`,
    },
  ]
}

type Sum = 'outstanding' | 'suspended' | 'deferred' | 'payable' | 'disputed'
/** One sum per currency; a charge whose amount is unknown is counted apart, never as 0 */
export function totals(lines: { currency: string; parts: Charge[] }[]) {
  const currencies = [...new Set(lines.map(l => l.currency))].sort()
  return currencies.map(currency => {
    const parts = lines.filter(l => l.currency === currency).flatMap(l => l.parts)
    const sum = (key: Sum) => add(parts.map(p => p[key] ?? 0))
    return {
      ...{ currency, unknown: parts.filter(p => p.outstanding === null).length },
      ...{ outstanding: sum('outstanding'), suspended: sum('suspended'), deferred: sum('deferred') },
      ...{ payable: sum('payable'), disputed: sum('disputed') },
    }
  })
}

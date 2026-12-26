// The forms for the acceptance by users: invented records add up, and the comparison hides nothing.
import { expect, it } from 'vitest'
import { FORMS, compareFigures, csv, invented, parse } from '../../scripts/uat-kit.mjs'

const rows = invented() as Record<string, (string | number)[][]>
const table = (name: keyof typeof FORMS) => parse(csv(FORMS[name], rows[name])) as Record<string, string>[]

it('has the numbers of records that the plan asks for, the same every time', () => {
  const kinds = table('orders').map(r => r.kind)
  expect([kinds.filter(k => k === 'PO').length, kinds.filter(k => k === 'SO').length]).toEqual([20, 20])
  const modules = table('declarations').map(r => r.module)
  expect(['FNL', 'DRW', 'TAD', 'FZN', 'EZN', 'TMP'].map(m => modules.filter(x => x === m).length)).toEqual([10, 10, 10, 5, 5, 3]) // prettier-ignore
  expect(invented()).toEqual(rows)
  for (const trait of ['high value', 'disputed', 'amended', 'partly delivered', 'closed'])
    expect(table('declarations').some(r => r.state === trait)).toBe(true)
})

it('declares no more of an order than it has', () => {
  const ordered = new Map(table('orders').map(r => [r.order_no, Number(r.quantity)]))
  const declared = new Map<string, number>()
  for (const r of table('declarations')) declared.set(r.order_no, (declared.get(r.order_no) ?? 0) + Number(r.quantity))
  for (const [order, quantity] of declared) expect(quantity, order).toBeLessThanOrEqual(ordered.get(order) ?? 0)
})

it('worked out by hand: 100 kg at 13.25 dollars; a fifth of it with 10 % duty and 14 % VAT', () => {
  const of = (id: string, figure: string, currency: string) =>
    table('expected').find(r => r.case === id && r.figure === figure && r.currency === currency)?.expected
  expect(of('UAT-PO-01', 'order amount', 'USD')).toBe('1325.00')
  expect(of('UAT-FNL-01', 'duty', 'EGP')).toBe('1325.00')
  expect(of('UAT-FNL-01', 'VAT', 'EGP')).toBe('2040.50')
  expect(of('UAT-EDF-01', 'support still to come', 'EGP')).toBe('3000.00')
})

it('says what differs, what is missing and what nobody signed', () => {
  const want = { case: 'A', line: '1', figure: 'duty', period: '2026', currency: 'EGP', expected: '10.00' }
  const got = { ...want, actual: '10.01' }
  const result = (e: object[], a: object[]) => compareFigures(e, a).map(r => [r[7], r[8]])
  expect(result([want], [got])).toEqual([['0.01', 'DIFFERENT']])
  expect(result([want], [{ ...got, actual: '10' }])).toEqual([['0.00', 'SAME, NOT SIGNED']])
  expect(result([{ ...want, signed_on: '2027-01-03' }], [{ ...got, actual: '10' }])).toEqual([['0.00', 'SAME']])
  expect(result([want], [{ ...got, currency: 'USD' }])).toEqual([['', 'MISSING'], ['', 'MISSING']]) // prettier-ignore
})

it('reads back what it writes, also a comma and a quote', () => {
  expect(parse(csv('a,b', [['x, y', 'say "no"'], ['', 2]]))).toEqual([{ a: 'x, y', b: 'say "no"' }, { a: '', b: '2' }]) // prettier-ignore
})

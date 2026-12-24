import { describe, expect, it } from 'vitest'
import {
  certificateForm,
  countsOf,
  difference,
  lineKey,
  nextStart,
  partValue,
  periodFile,
  ruleForm,
  stepsFor,
  withPart,
  type Certificate,
  type Lot,
  type Period,
  type PeriodLine,
  type Rule,
} from '@/features/zones/lib/zones'

const line = { item_code: 'YARN', lot_no: 'D-1/1', book: 0.3, counted: null, reason: null } as PeriodLine
const period = (regime: string, first_day: string, last_day: string) => ({ regime, first_day, last_day }) as Period

describe('a period of customs custody', () => {
  it('compares what was counted with the book, and says nothing while nothing was counted', () => {
    expect(difference(0.3, '0.1')).toBe(-0.2)
    expect(difference(5, '0')).toBe(-5)
    expect(difference(5, ' ')).toBeNull()
    expect(difference(5, 'five')).toBeNull()
  })
  it('starts the day after the last one of the same regime', () => {
    const periods = [
      period('FREE_ZONE', '2026-02-01', '2026-02-28'),
      period('FREE_ZONE', '2026-01-01', '2026-01-31'),
      period('ECONOMIC_ZONE', '2026-01-01', '2026-12-31'),
    ]
    expect(nextStart(periods, 'FREE_ZONE')).toBe('2026-03-01')
    expect(nextStart(periods, 'ECONOMIC_ZONE')).toBe('2027-01-01')
    expect(nextStart(periods, 'BONDED')).toBe('')
  })
  it('keeps a count of 0 apart from no count', () => {
    expect(countsOf([line, { ...line, lot_no: 'D-2/1', counted: 0, reason: 'Fire' }])).toEqual({
      [lineKey(line)]: { counted: '', reason: '' },
      'YARN|D-2/1': { counted: '0', reason: 'Fire' },
    })
  })
  it('writes the period to a file with its differences', () => {
    const [row] = periodFile(period('FREE_ZONE', '2026-01-01', '2026-01-31'), [{ ...line, book: 10, counted: 8 }])
    expect(row).toMatchObject({ CODE: 'YARN', 'LAST DAY': '2026-01-31', BOOK: 10, COUNTED: 8, DIFFERENCE: -2 })
  })
})

describe('a component certificate', () => {
  const lot = { unit_value: 12.345 } as Lot
  it('takes the value of a foreign part from its import, and does not guess it', () => {
    expect(partValue(lot, '10')).toBe(123.45)
    expect(partValue(lot, '')).toBeNull()
    expect(partValue({ ...lot, unit_value: null }, '10')).toBeNull()
    expect(partValue(undefined, '10')).toBeNull()
  })
  it('is changed only as a draft, and leaves custody only when approved', () => {
    const steps = (status: Certificate['status']) => stepsFor({ status }).map(s => s.action)
    expect(steps('DRAFT')).toEqual(['APPROVE', 'CANCEL'])
    expect(steps('APPROVED')).toEqual(['RELEASE', 'BACK', 'CANCEL'])
    expect(steps('RELEASED')).toEqual(['BACK'])
    expect(steps('CANCELLED')).toEqual([])
  })
  it('opens with what is stored; an unknown cost stays empty and is not 0', () => {
    const f = certificateForm({ id: 'x', operating_cost: 0, manufacturing_cost: null }, '2026-01-05')
    expect(f).toMatchObject({ operating_cost: '0', manufacturing_cost: '', made_on: '2026-01-05', lines: [] })
    const two = withPart(withPart(f, 'FOREIGN'), 'LOCAL')
    expect(two.lines.map(l => [l.id, l.kind])).toEqual([
      [1, 'FOREIGN'],
      [2, 'LOCAL'],
    ])
  })
})

it('a valuation rule opens empty, or with what is stored', () => {
  expect(ruleForm()).toMatchObject({ basis: 'FOREIGN_PARTS', with_costs: false, source_id: '' })
  const stored = { id: 'r', basis: 'PRODUCT_PRICE', capped: true, effective_to: null, note: null } as Rule
  expect(ruleForm(stored)).toMatchObject({ basis: 'PRODUCT_PRICE', capped: true, effective_to: '', note: '' })
})

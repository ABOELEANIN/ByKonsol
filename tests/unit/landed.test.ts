import { describe, expect, it } from 'vitest'
import {
  boxForm,
  chargeForm,
  chargePayload,
  costRows,
  kindForm,
  kindsIn,
  labelIn,
  lotKey,
  money,
  qty,
  STAGES,
  totalOf,
  type CostFile,
  type Duty,
  type LotCost,
  type Part,
} from '@/features/landed/lib/landed'

const part = (charge_code: string, amount: number) => ({ charge_code, amount, treatment: 'STOCK' }) as Part
const lot = (l: Partial<LotCost>) => ({ item_code: 'YARN', lot_no: 'A|1', charges: [], total: 1, ...l }) as LotCost
const file = (lots: LotCost[]) => ({ consignment: 'ICD-1', currency: 'EGP', lots, charges: [] }) as unknown as CostFile
const duty = (d: Partial<Duty>) => ({ state: 'PAID', amount: 100, refunded: 0, refund_due: 0, ...d }) as Duty

describe('landed cost', () => {
  it('has no total while one lot is unknown', () => {
    expect(totalOf([lot({ total: 60 }), lot({ total: 40 })])).toBe(100)
    expect(totalOf([lot({ total: 60 }), lot({ total: null })])).toBeNull()
  })
  it('writes every kind of cost in the file, also for a lot that has none of it', () => {
    const lots = [lot({ charges: [part('PORT', 5), part('FREIGHT', 7)] }), lot({ duty: duty({}), final: true })]
    expect(kindsIn(lots)).toEqual(['FREIGHT', 'PORT'])
    const [first, second] = costRows(file(lots))
    expect(first).toMatchObject({ CONSIGNMENT: 'ICD-1', FREIGHT: 7, PORT: 5, 'DUTY STATE': '', FINAL: 'NO' })
    expect(second).toMatchObject({ FREIGHT: 0, PORT: 0, 'DUTY STATE': 'PAID', DUTY: 100, FINAL: 'YES' })
  })
})

describe('the windows', () => {
  it('a cost is for the whole consignment or for one lot, also when its number has a line in it', () => {
    const f = { ...chargeForm(file([]), '2026-12-24'), charge_code: 'FREIGHT', amount: '5' }
    expect(f).toMatchObject({ currency: 'EGP', stage: 'ESTIMATE', charge_date: '2026-12-24' })
    expect(chargePayload('ICD-1', f)).toMatchObject({ consignment: 'ICD-1', item_code: '', lot_no: '' })
    const one = chargePayload('ICD-1', { ...f, lot: lotKey(lot({})) })
    expect(one).toMatchObject({ item_code: 'YARN', lot_no: 'A|1' })
    expect(one).not.toHaveProperty('lot')
  })
  it('a new kind begins with this year, an old one keeps its day', () => {
    expect(kindForm({}, '2026-12-24')).toMatchObject({
      isNew: true,
      service: '+',
      basis: 'VALUE',
      effective_from: '2026-01-01',
    })
    expect(kindForm({ charge_code: 'PORT', used: true, effective_from: '2025-05-05' }, '2026-12-24')).toMatchObject({
      ...{ isNew: false, used: true, service: '', effective_from: '2025-05-05' },
    })
  })
  it('a container shows only what was entered for itself', () => {
    const f = boxForm(
      { unit_id: 'u', container_no: 'C', arrived_on: '2026-12-01', free_days: 5, own_free: null },
      'EGP',
    )
    expect(f).toMatchObject({ id: 'u', arrived_on: '', free_days: '', currency: 'EGP' })
  })
})

it('numbers and words', () => {
  expect([money(1234.5), money(null), qty(1.23456), qty(undefined)]).toEqual(['1,234.50', '—', '1.2346', '—'])
  expect([labelIn(STAGES, 'ACTUAL'), labelIn(STAGES, 'X'), labelIn(STAGES, null)]).toEqual(['Actual cost', 'X', '—'])
})

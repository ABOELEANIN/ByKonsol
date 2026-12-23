import { describe, expect, it } from 'vitest'
import {
  attrsOf,
  fmtAttr,
  formOf,
  orgLabel,
  payloadOf,
  typeName,
  type ItemRow,
  type Meta,
} from '@/features/items/lib/itemForm'

const row = (p: Record<string, unknown> = {}) =>
  ({
    item_code: 'A-1',
    description: 'Flour',
    status: 'ACTIVE',
    net_weight_kg: 1.5,
    attrs: { x: 1 },
    ...p,
  }) as unknown as ItemRow
const col = (key: string, type: string, required = false) => ({ key, label: key, type, options: null, required })

describe('an organization in a picker', () => {
  it('shows its name, its code and how many goods & services it has', () => {
    expect(orgLabel({ name: 'Lotus Trading', company_uid: 'EG000000001', items: 23547 })).toBe(
      'Lotus Trading · EG000000001 (23,547)',
    )
  })
})

describe('the form of a goods/service', () => {
  it('starts empty, or as a copy of the record', () => {
    expect(formOf(null)).toMatchObject({ type_code: 'UNSORTED', base_uom: 'PCS', status: 'ACTIVE', attrs: {} })
    const r = row({ attrs: null })
    expect(formOf(r)).toMatchObject({ description: 'Flour', attrs: {} })
    expect(formOf(r)).not.toBe(r)
  })
  it('is sent with a code in capitals when it is new, and the stored code when it is not', () => {
    const f = { ...formOf(null), item_code: ' b-2 ', net_weight_kg: '' } as ItemRow
    expect(payloadOf(f, null, {})).toMatchObject({ item_code: 'B-2', net_weight_kg: '', is_purchasable: true })
    expect(payloadOf({ ...row(), item_code: 'changed' }, row(), { y: 2 })).toMatchObject({
      ...{ item_code: 'A-1', net_weight_kg: '1.5', attrs: { y: 2 }, is_sellable: false },
    })
  })
})

describe("the organization's own columns", () => {
  const columns = [col('grade', 'text', true), col('thick', 'number'), col('fair', 'yesno')]
  const check = (attrs: Record<string, unknown>) => attrsOf(row({ attrs }), columns)
  it('are checked: what is required, and what must be a number', () => {
    expect(check({ grade: '' }).wrong).toBe('grade is required')
    expect(check({ grade: 'A', thick: 'two' }).wrong).toBe('thick must be a number')
  })
  it('keep false and 0, turn numbers into numbers, and leave out what is empty', () => {
    expect(check({ grade: 0, thick: '2.5', fair: false, other: null })).toEqual({
      ...{ attrs: { grade: 0, thick: 2.5, fair: false }, wrong: '' },
    })
  })
  it('read as words in the list', () => {
    expect([true, false, null, undefined, 0, 'a'].map(fmtAttr)).toEqual(['Yes', 'No', '', '', '0', 'a'])
  })
})

it('a type is shown by its name, or its code when it is not in the list', () => {
  const meta = { types: [{ code: 'RAW', name: 'Raw material' }] } as unknown as Meta
  expect([typeName(meta, 'RAW'), typeName(meta, 'OLD')]).toEqual(['Raw material', 'OLD'])
})

import { describe, expect, it } from 'vitest'
import {
  axesOf,
  axisCode,
  moved,
  namedAxes,
  packLines,
  packUnits,
  recipeOf,
  sameAxes,
  shortCode,
  sizeQuantities,
  valueCode,
  withValue,
} from '@/features/items/lib/variants'

const axis = (name: string, values: string[] = []) => ({ axis: name, scale: 'S', label: '', values })

describe('codes', () => {
  it('are capitals without spaces and other signs, up to 20', () => {
    expect(axisCode('size 1-a_b/')).toBe('SIZE1A_B')
    expect(valueCode('x/l 1.5_-é')).toBe('X/L1.5_')
    expect(axisCode('a'.repeat(30))).toHaveLength(20)
    expect(valueCode('a'.repeat(30))).toHaveLength(20)
  })
  it('of a variant are shown without the code of the style', () => {
    expect(shortCode('SHIRT-RED-M', 'SHIRT')).toBe('RED-M')
  })
})

describe('the axes of a style', () => {
  it('are read with their values as text', () => {
    const row = { axis: 'SIZE', scale: 'S', label: null as unknown as string }
    expect(axesOf([{ ...row, values: [38, 'M'] }, row])).toEqual([axis('SIZE', ['38', 'M']), axis('SIZE')])
  })
  it('without a name are not saved and do not count as a change', () => {
    expect(namedAxes([axis('SIZE'), axis('')])).toEqual([{ ...axis('SIZE'), label: 'SIZE' }])
    expect(namedAxes([{ ...axis('SIZE'), label: 'Sizes' }])[0].label).toBe('Sizes')
    expect(sameAxes([axis('SIZE'), axis('')], [axis('SIZE')])).toBe(true)
    expect(sameAxes([axis('SIZE', ['M'])], [axis('SIZE')])).toBe(false)
  })
  it('get and lose a value by its tick', () => {
    expect(withValue(['S'], 'M', true)).toEqual(['S', 'M'])
    expect(withValue(['S', 'M'], 'S', false)).toEqual(['M'])
  })
})

it('a line moves one place, and not beyond the ends', () => {
  expect(moved(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
  expect(moved(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b'])
  expect(moved(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
  expect(moved(['a', 'b'], 1, 1)).toEqual(['a', 'b'])
})

it('the draft recipe of the style itself is taken first', () => {
  const r = (item_code: string, status: string, recipe_id: number) => ({ item_code, status, recipe_id })
  expect(recipeOf([r('B', 'DRAFT', 1), r('A', 'ACTIVE', 2), r('A', 'DRAFT', 3)], 'A')).toBe(3)
  expect(recipeOf([r('B', 'DRAFT', 1), r('A', 'ACTIVE', 2)], 'A')).toBe(2)
  expect(recipeOf([r('B', 'DRAFT', 1)], 'A')).toBeNull()
})

it('a pack holds what was typed above zero', () => {
  const qty = { S: '1', M: '2', L: '', XL: '0', XXL: 'x' }
  expect(packUnits(qty)).toBe(3)
  expect(packLines(qty)).toEqual([
    { code: 'S', qty: 1 },
    { code: 'M', qty: 2 },
  ])
})

it('quantities by size leave out lines without an axis and empty boxes, but keep zero', () => {
  expect(
    sizeQuantities([
      { line_no: 1, axis: 'SIZE', by: { S: '1.5', M: '', L: '0' } },
      { line_no: 2, axis: '', by: { S: '9' } },
    ]),
  ).toEqual([{ line_no: 1, axis: 'SIZE', by: { S: 1.5, L: 0 } }])
})
